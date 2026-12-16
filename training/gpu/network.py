"""32px training path for the pinned LiliPixel V1 model, with LoRA on attention."""
import math

import torch
from torch import nn
from torch.nn import functional as F
from safetensors.torch import load_file


def norm(x, weight):
    return x * torch.rsqrt((x * x).mean(dim=-1, keepdim=True) + 1e-6) * weight


def rotate(x, cos, sin):
    return x * cos + torch.cat((-x[..., 24:], x[..., :24]), dim=-1) * sin


def positions():
    # 96 caption positions come before the 32 x 32 image tokens.
    i = torch.arange(1120)
    row = torch.where(i < 96, -i-1, (i-96)//32)
    col = torch.where(i < 96, 0, (i-96)%32)
    freq = 10000.0 ** (-torch.arange(12).float()/12)
    z = torch.cat([row[:, None]*freq, col[:, None]*freq], -1).repeat(1, 2)
    return z.cos(), z.sin()


class Residual(nn.Module):
    def __init__(self, rank, out_features):
        super().__init__()
        self.a = nn.Parameter(torch.randn(rank, 768) / math.sqrt(768))
        self.b = nn.Parameter(torch.zeros(out_features, rank))

    def forward(self, x):
        return F.linear(F.linear(x, self.a), self.b)


class SpriteTransformer(nn.Module):
    def __init__(self, path, device, layers=4, rank=4):
        super().__init__()
        if not (1 <= layers <= 24 and 1 <= rank <= 64):
            raise ValueError("Invalid LoRA size")
        self.device = device
        self.start = 24-layers
        # Read tensors only. None of the downloaded module code is imported.
        weights = load_file(path, device="cpu")
        self.weights = {key.removeprefix("inner."): w.to(device)
                        for key, w in weights.items()}
        self.cos, self.sin = (p.to(device) for p in positions())
        self.adapters = nn.ModuleDict()
        for i in range(self.start, 24):
            self.adapters[f"qkv{i}"] = Residual(rank, 2304)
            self.adapters[f"out{i}"] = Residual(rank, 768)
        self.adapters.to(device)

    def block(self, h, index, modulation):
        w = self.weights
        key = f"blocks.{index}."
        m = modulation + w[key+"table"]
        a, b, c, d, e, f = m.split(1, dim=1)
        x = norm(h, w[key+"norm1.weight"]) * (1+b) + a
        qkv = F.linear(x, w[key+"qkv.weight"])
        if index >= self.start:
            qkv = qkv + self.adapters[f"qkv{index}"](x)
        q,k,v = [t.reshape(h.size(0),1120,16,48).transpose(1,2)
                 for t in qkv.split(768, dim=-1)]
        q = rotate(q,self.cos,self.sin)
        k = rotate(k,self.cos,self.sin)
        prob = torch.softmax((q @ k.transpose(-1,-2)) * (48**-0.5), dim=-1)
        attn = (prob @ v).transpose(1,2).reshape(h.size(0),1120,768)
        out = F.linear(attn,w[key+"proj_out.weight"])
        if index >= self.start:
            out = out + self.adapters[f"out{index}"](attn)
        h = h + c * out
        x = norm(h, w[key+"norm2.weight"]) * (1+e) + d
        gated = F.silu(F.linear(x,w[key+"fc1.weight"])) * F.linear(x,w[key+"fc3.weight"])
        return h + f * F.linear(gated,w[key+"fc2.weight"])

    def forward(self, x, times, features, mask, drop):
        w = self.weights
        image = F.linear(x, w["x_projs.1.weight"])
        text = F.linear(norm(features,w["txt_norm.weight"]),w["txt_proj.weight"])
        keep = mask.unsqueeze(-1)
        text = keep*text + (1-keep)*w["pad_emb"]
        text = drop*w["null_txt"] + (1-drop)*text
        keep = drop + (1-drop)*keep
        pooled = (text*keep).sum(1)/keep.sum(1).clamp(min=1)
        # Time embeddings are prepared on the host along with the noise.
        angles = times.reshape(-1,1)*1000 * torch.exp(-math.log(10000)*torch.arange(384)/384)
        t = torch.cat([angles.cos(),angles.sin()],dim=1).to(self.device)
        for i in (0,2):
            t = F.linear(t if i == 0 else F.silu(t),
                         w[f"time_mlp.{i}.weight"],w[f"time_mlp.{i}.bias"])
        cond = F.silu(t+pooled+w["res_emb.weight"][1])
        mod = F.linear(cond,w["mod.weight"],w["mod.bias"]).reshape(-1,6,768)
        h = torch.cat([text,image],dim=1)
        for i in range(24):
            h = self.block(h,i,mod)
            # Limit the DirectML command queue. Completed attention intermediates
            # can be recycled instead of competing with the next layer's tensors.
            if (i+1) % 6 == 0:
                h.detach()[0,0,0].cpu().item()
        return F.linear(norm(h[:,96:],w["norm_out.weight"]),
                        w["outs.1.weight"],w["outs.1.bias"])
