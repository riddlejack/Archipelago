using UnityEngine;

namespace Photocopy
{
    /// <summary>Lets the water's small waves run with the wind. The waves are a tile of their own over the water's picture, some metres wide.</summary>
    public class Ripples : MonoBehaviour
    {
        public float metres = 1000; // how wide the water's picture is
        public float tile = 9;
        public Vector2 wind = new Vector2(.5f, .3f); // metres a second
        public Material[] waters = new Material[0];

        public void Set(Material m, int i)
        {
            if (waters.Length <= i)
                System.Array.Resize(ref waters, i + 1);
            waters[i] = m;
            m.SetTextureScale("_DetailAlbedoMap", Vector2.one * Mathf.Max(1, Mathf.Round(metres / tile)));
        }

        void Update()
        {
            foreach (Material m in waters)
                if (m != null)
                    m.SetTextureOffset("_DetailAlbedoMap", wind * Time.time / tile);
        }
    }
}
