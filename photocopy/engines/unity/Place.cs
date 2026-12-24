using System;
using UnityEngine;

namespace Photocopy
{
    /// <summary>What place.json says of a place. Its numbers are the file's own: metres, x east, y up, z south.</summary>
    [Serializable]
    public class Facts
    {
        public string title;
        public Stand[] stands;
        public Lit light;

        /// <summary>A spot to stand on: where a photo was taken, or where the place looks best.</summary>
        [Serializable]
        public class Stand
        {
            public string name;
            public float[] at;
            public float[] ahead;
            public float[] above;
            public float vfov;
            public float[] shift;
            public float width;
            public float height;
            public string photo;
        }

        [Serializable]
        public class Lit
        {
            public float[] exposure;
            public float[] sun;
            public float[] way;
            public float[] horizon;
            public float air;
            public float haze;
        }

        /// <summary>glTF is right-handed and Unity left-handed; the importer turns x about, and so does this.</summary>
        public static Vector3 Point(float[] p)
        {
            return new Vector3(-p[0], p[1], p[2]);
        }
    }

    /// <summary>Holds the spots of a place, and sends its walker to them with the keys 1 to 9.</summary>
    public class Place : MonoBehaviour
    {
        public TextAsset json;
        public Walker walker;
        public Texture2D[] photos;

        Facts facts;
        int here;
        bool over;

        public Facts Read()
        {
            return facts ??= JsonUtility.FromJson<Facts>(json.text);
        }

        void Start()
        {
            Go(0);
        }

        public void Go(int i)
        {
            here = i;
            walker.Stand(Read().stands[i]);
        }

        void Update()
        {
            for (int i = 0; i < Mathf.Min(9, Read().stands.Length); i++)
                if (Keys.Hit(i))
                    Go(i);
            if (Keys.HitPhoto() && Photo() != null)
            {
                if (!over)
                    Go(here);
                over = !over;
            }
        }

        Texture2D Photo()
        {
            return photos != null && here < photos.Length ? photos[here] : null;
        }

        /// <summary>C lays the photo over the place, as large as the camera's own height.</summary>
        void OnGUI()
        {
            Texture2D p = Photo();
            if (!over || p == null)
                return;
            float w = Screen.height * (float)p.width / p.height;
            GUI.color = new Color(1, 1, 1, .6f);
            GUI.DrawTexture(new Rect((Screen.width - w) / 2, 0, w, Screen.height), p);
        }
    }
}
