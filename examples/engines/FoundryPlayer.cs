using System;
using System.Collections.Generic;
using UnityEngine;

// Attach to a SpriteRenderer. Assign atlas.png and clips.json in the Inspector.
[RequireComponent(typeof(SpriteRenderer))]
public class FoundryPlayer : MonoBehaviour
{
    public Texture2D atlas;
    public TextAsset manifest;
    public string startClip = "Run_SE";
    [Min(1)] public float pixelsPerUnit = 32;

    [Serializable] class Sheet
    {
        public int version, width, height;
        public int[] pivot;
        public Clip[] clips;
    }
    [Serializable] class Clip
    {
        public string name;
        public int fps;
        public bool loop;
        public Frame[] frames;
    }
    [Serializable] class Frame { public int x, y, w, h; }

    SpriteRenderer target;
    readonly Dictionary<string, Clip> clips = new Dictionary<string, Clip>();
    readonly Dictionary<string, Sprite[]> sprites = new Dictionary<string, Sprite[]>();
    Clip current;
    float elapsed;

    void Awake()
    {
        if (!atlas || !manifest)
        {
            Debug.LogError("Assign the atlas PNG and clips JSON.", this);
            enabled = false;
            return;
        }
        var sheet = JsonUtility.FromJson<Sheet>(manifest.text);
        if (sheet == null || sheet.version != 1 || sheet.clips == null ||
            sheet.width != atlas.width || sheet.height != atlas.height)
        {
            Debug.LogError("Check clips.json and disable texture resizing.", this);
            enabled = false;
            return;
        }
        target = GetComponent<SpriteRenderer>();
        atlas.filterMode = FilterMode.Point;
        foreach (var clip in sheet.clips)
        {
            clips.Add(clip.name, clip);
            var cells = new Sprite[clip.frames.Length];
            sprites.Add(clip.name, cells);
            for (int i = 0; i < cells.Length; i++)
            {
                var f = clip.frames[i];
                var rect = new Rect(f.x, atlas.height - f.y - f.h, f.w, f.h);
                var pivot = new Vector2((float)sheet.pivot[0] / f.w, 1f - (float)sheet.pivot[1] / f.h);
                cells[i] = Sprite.Create(atlas, rect, pivot, pixelsPerUnit, 0, SpriteMeshType.FullRect);
            }
        }
        Play(clips.ContainsKey(startClip) ? startClip : sheet.clips[0].name);
    }

    public void Play(string name)
    {
        if (!clips.TryGetValue(name, out var next)) return;
        current = next;
        elapsed = 0;
        target.sprite = sprites[name][0];
    }

    void Update()
    {
        if (current == null) return;
        elapsed += Time.deltaTime;
        var cells = sprites[current.name];
        int i = Mathf.FloorToInt(elapsed * current.fps);
        target.sprite = cells[current.loop ? i % cells.Length : Mathf.Min(i, cells.Length - 1)];
        if (!current.loop && i >= cells.Length) current = null;
    }

    void OnDestroy()
    {
        foreach (var cells in sprites.Values)
            foreach (var sprite in cells) Destroy(sprite);
    }
}
