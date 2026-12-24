using System.Collections.Generic;
using System.IO;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.Rendering;
using UnityEngine.SceneManagement;
#if PHOTOCOPY_URP
using UnityEngine.Rendering.Universal;
#endif

namespace Photocopy
{
    /// <summary>Makes the scene out of place.glb: solid ground and walls, the hour's sun and sky, water that moves, and somebody to walk about.</summary>
    public class Builder : AssetPostprocessor
    {
        const string Importer = "com.unity.cloud.gltfast"; // Unity's own reader of .glb files
        static readonly string[] Solid = { "Ground, at the camera", "Ground, round the camera", "Ground, near", "Ground, middle", "Buildings", "Pavement", "Rock faces", "Great wall", "Rocks", "Street", "Bridges", "Posts and rails" };
        static readonly string[] Unshadowed = { "Trees far off", "Ground, far", "Ground, horizon", "Water" };

        // ------------------------------------------------------------------------------------ when the folder arrives

        [InitializeOnLoadMethod]
        static void Fetch()
        {
#if !PHOTOCOPY_GLTF
            if (SessionState.GetBool("Photocopy fetches glTFast", false))
                return;
            SessionState.SetBool("Photocopy fetches glTFast", true);
            Debug.Log("Photocopy: adding " + Importer + ", which reads place.glb. Unity will then import it, which takes a few minutes.");
            UnityEditor.PackageManager.Client.Add(Importer);
#endif
        }

        void OnPreprocessTexture()
        {
            if (Path.GetFileName(assetPath) != "sky.hdr" || !File.Exists(Beside(assetPath, "place.json")))
                return;
            TextureImporter t = (TextureImporter)assetImporter;
            t.maxTextureSize = 4096;
            t.mipmapEnabled = false;
            t.npotScale = TextureImporterNPOTScale.None;
            t.wrapModeU = TextureWrapMode.Repeat;
            t.wrapModeV = TextureWrapMode.Clamp;
        }

        static void OnPostprocessAllAssets(string[] imported, string[] deleted, string[] moved, string[] movedFrom)
        {
            foreach (string p in imported)
            {
                string glb = p;
                if (Path.GetFileName(p) == "place.glb" && File.Exists(Beside(p, "place.json")) && !File.Exists(Beside(p, "Place.unity")))
                    EditorApplication.delayCall += () => Build(Path.GetDirectoryName(glb).Replace('\\', '/'));
            }
        }

        static string Beside(string path, string name)
        {
            return Path.GetDirectoryName(path).Replace('\\', '/') + "/" + name;
        }

        [MenuItem("Tools/Photocopy/Build the scene again")]
        static void Again()
        {
            bool any = false;
            foreach (string id in AssetDatabase.FindAssets("place t:TextAsset"))
            {
                string p = AssetDatabase.GUIDToAssetPath(id);
                if (Path.GetFileName(p) != "place.json" || !File.Exists(Beside(p, "place.glb")))
                    continue;
                any = true;
                Build(Path.GetDirectoryName(p).Replace('\\', '/'));
            }
            if (!any)
                Debug.LogError("Photocopy: there is no folder with place.glb and place.json in this project.");
        }

        // ------------------------------------------------------------------------------------ the scene

        static void Build(string home)
        {
            GameObject world = AssetDatabase.LoadAssetAtPath<GameObject>(home + "/place.glb");
            TextAsset json = AssetDatabase.LoadAssetAtPath<TextAsset>(home + "/place.json");
            if (world == null || json == null)
            {
                Debug.LogWarning("Photocopy: place.glb is not imported yet. When glTFast is installed, right-click place.glb, Reimport, and choose Tools > Photocopy > Build the scene again.");
                return;
            }
            if (!EditorSceneManager.SaveCurrentModifiedScenesIfUserWantsTo())
                return;
            Facts facts = JsonUtility.FromJson<Facts>(json.text);
            Scene scene = EditorSceneManager.NewScene(NewSceneSetup.EmptyScene, NewSceneMode.Single);
            GameObject root = (GameObject)PrefabUtility.InstantiatePrefab(world, scene);
            root.name = facts.title;

            List<Texture2D> photos = new List<Texture2D>();
            foreach (Facts.Stand s in facts.stands)
                photos.Add(string.IsNullOrEmpty(s.photo) ? null : AssetDatabase.LoadAssetAtPath<Texture2D>(home + "/" + s.photo));
            Dress(root, home);
            Light(facts, home);
            Camera eye = Somebody(out Walker walker);
            Place place = new GameObject("Place").AddComponent<Place>();
            place.json = json;
            place.walker = walker;
            place.photos = photos.ToArray();
            walker.Stand(facts.stands[0]);
            Look(eye, home);

            EditorSceneManager.SaveScene(scene, home + "/Place.unity");
            AssetDatabase.SaveAssets();
            Debug.Log("Photocopy: " + facts.title + " is ready in " + home + "/Place.unity. Press Play to walk in it.");
        }

        static bool Among(string name, string[] these)
        {
            foreach (string s in these)
                if (name.StartsWith(s) || name.StartsWith(s.Replace(",", "")))
                    return true;
            return false;
        }

        static void Dress(GameObject root, string home)
        {
            foreach (Light l in root.GetComponentsInChildren<Light>(true))
                l.enabled = false; // the sun below stands in for the file's own
            foreach (Camera c in root.GetComponentsInChildren<Camera>(true))
                c.enabled = false;
            foreach (MeshFilter f in root.GetComponentsInChildren<MeshFilter>(true))
            {
                // a mesh of several materials may come as children, so its parents' names count too
                string name = f.name;
                for (Transform t = f.transform; t != null && t != root.transform; t = t.parent)
                    if (Among(t.name, Solid) || Among(t.name, Unshadowed) || t.name.StartsWith("Photo card"))
                        name = t.name;
                Renderer r = f.GetComponent<Renderer>();
                if (name.StartsWith("Photo card"))
                    f.gameObject.SetActive(false);
                if (Among(name, Solid) && f.sharedMesh != null)
                    f.gameObject.AddComponent<MeshCollider>().sharedMesh = f.sharedMesh;
                if (r != null && Among(name, Unshadowed))
                    r.shadowCastingMode = ShadowCastingMode.Off;
                if (r != null && name.StartsWith("Water"))
                    Wet(r, home);
            }
        }

        // ------------------------------------------------------------------------------------ water

        static void Wet(Renderer r, string home)
        {
            Material[] all = r.sharedMaterials;
            for (int i = 0; i < all.Length; i++)
            {
                if (all[i] == null || !all[i].name.StartsWith("Water"))
                    continue;
                string path = home + "/" + all[i].name + ".mat";
                Material m = AssetDatabase.LoadAssetAtPath<Material>(path);
                if (m == null)
                {
                    m = new Material(Shader.Find(GraphicsSettings.currentRenderPipeline != null ? "Universal Render Pipeline/Lit" : "Standard"));
                    AssetDatabase.CreateAsset(m, path);
                }
                // the picture under the mirror is glTFast's; it has called it by either name
                foreach (string from in new[] { "baseColorTexture", "_MainTex" })
                    if (all[i].HasProperty(from) && all[i].GetTexture(from) != null)
                    {
                        foreach (string to in new[] { "_BaseMap", "_MainTex" })
                            if (m.HasProperty(to))
                                m.SetTexture(to, all[i].GetTexture(from));
                        break;
                    }
                if (all[i].HasProperty("baseColorFactor"))
                    foreach (string to in new[] { "_BaseColor", "_Color" })
                        if (m.HasProperty(to))
                            m.SetColor(to, all[i].GetColor("baseColorFactor"));
                foreach (string to in new[] { "_Smoothness", "_Glossiness" })
                    if (m.HasProperty(to))
                        m.SetFloat(to, .93f);
                m.SetFloat("_Metallic", 0);
                m.SetTexture("_BumpMap", Waves(home)); // stretched over the whole picture, it is the long swell
                m.SetFloat("_BumpScale", .05f);
                m.SetTexture("_DetailNormalMap", Waves(home));
                m.SetFloat("_DetailNormalMapScale", .5f);
                m.EnableKeyword("_DETAIL_MULX2"); // the older pipeline's word for it, and the newer's
                m.EnableKeyword("_NORMALMAP");
                m.EnableKeyword("_DETAIL_SCALED");
                Ripples p = r.GetComponent<Ripples>() ?? r.gameObject.AddComponent<Ripples>();
                p.metres = r.bounds.size.x > 0 ? r.bounds.size.x : 1000;
                p.Set(m, i);
                all[i] = m;
            }
            r.sharedMaterials = all;
        }

        /// <summary>A tile of small waves, made once.</summary>
        static Texture2D Waves(string home)
        {
            string path = home + "/Waves.png";
            Texture2D t = AssetDatabase.LoadAssetAtPath<Texture2D>(path);
            if (t != null)
                return t;
            const int N = 512;
            System.Random dice = new System.Random(4);
            float[] kx = new float[48], ky = new float[48], at = new float[48], size = new float[48];
            for (int w = 0; w < 48; w++)
            {
                // whole numbers of waves across the tile, most of them running one way
                double turn = (dice.NextDouble() + dice.NextDouble() - 1) * 1.6, k = 3 * System.Math.Pow(14, dice.NextDouble());
                kx[w] = Mathf.Round((float)(k * System.Math.Cos(turn)));
                ky[w] = Mathf.Round((float)(k * System.Math.Sin(turn)));
                at[w] = (float)(dice.NextDouble() * 2 * System.Math.PI);
                size[w] = .06f;
            }
            Color[] c = new Color[N * N];
            for (int y = 0; y < N; y++)
                for (int x = 0; x < N; x++)
                {
                    float sx = 0, sy = 0;
                    for (int w = 0; w < 48; w++)
                    {
                        float l = Mathf.Sqrt(kx[w] * kx[w] + ky[w] * ky[w]) + 1e-4f, s = Mathf.Cos(2 * Mathf.PI * (kx[w] * x + ky[w] * y) / N + at[w]) * size[w];
                        sx += s * kx[w] / l;
                        sy += s * ky[w] / l;
                    }
                    Vector3 n = new Vector3(-sx, -sy, 1).normalized;
                    c[y * N + x] = new Color(n.x * .5f + .5f, n.y * .5f + .5f, n.z * .5f + .5f);
                }
            t = new Texture2D(N, N, TextureFormat.RGB24, false);
            t.SetPixels(c);
            File.WriteAllBytes(path, t.EncodeToPNG());
            Object.DestroyImmediate(t);
            AssetDatabase.ImportAsset(path);
            TextureImporter how = (TextureImporter)AssetImporter.GetAtPath(path);
            how.textureType = TextureImporterType.NormalMap;
            how.wrapMode = TextureWrapMode.Repeat;
            how.anisoLevel = 8;
            how.SaveAndReimport();
            return AssetDatabase.LoadAssetAtPath<Texture2D>(path);
        }

        // ------------------------------------------------------------------------------------ light

        static void Light(Facts facts, string home)
        {
            Light sun = new GameObject("Sun").AddComponent<Light>();
            sun.type = LightType.Directional;
            sun.shadows = LightShadows.Soft;
            RenderSettings.sun = sun;
            Facts.Lit l = facts.light;
            if (l == null || l.exposure == null || l.exposure.Length < 3)
                return;
            // the picture's exposure is put into the lights, so nothing is left for the camera to do but its curve
            Vector3 s = new Vector3(l.sun[0] * l.exposure[0], l.sun[1] * l.exposure[1], l.sun[2] * l.exposure[2]);
            float power = Mathf.Max(s.x, s.y, s.z, 1e-6f);
            Color c = new Color(s.x / power, s.y / power, s.z / power);
            sun.color = c.gamma;
            sun.useColorTemperature = false;
            // Unity leaves out the pi that a dull surface divides by; without the linear setting it reads a light's strength as a screen's
            sun.intensity = GraphicsSettings.lightsUseLinearIntensity || GraphicsSettings.currentRenderPipeline != null ? power / Mathf.PI : Mathf.LinearToGammaSpace(power / Mathf.PI);
            sun.transform.rotation = Quaternion.LookRotation(-Facts.Point(l.way));

            string path = home + "/Sky.mat";
            Material sky = AssetDatabase.LoadAssetAtPath<Material>(path);
            if (sky == null)
            {
                sky = new Material(Shader.Find("Skybox/Panoramic"));
                AssetDatabase.CreateAsset(sky, path);
            }
            sky.SetTexture("_MainTex", AssetDatabase.LoadAssetAtPath<Texture2D>(home + "/sky.hdr"));
            sky.SetFloat("_Exposure", 1); // the file itself holds the exposure: see photocopy/engines
            sky.SetFloat("_Rotation", 270); // its middle is north
            EditorUtility.SetDirty(sky);
            RenderSettings.skybox = sky;
            RenderSettings.ambientMode = AmbientMode.Skybox;
            RenderSettings.ambientIntensity = 1;
            RenderSettings.defaultReflectionMode = DefaultReflectionMode.Skybox;
            RenderSettings.defaultReflectionResolution = 256;
            if (l.air > 0 && l.horizon != null && l.horizon.Length == 3)
            {
                RenderSettings.fog = true;
                RenderSettings.fogMode = FogMode.Exponential;
                RenderSettings.fogDensity = l.air + l.haze;
                RenderSettings.fogColor = new Color(l.horizon[0] * l.exposure[0], l.horizon[1] * l.exposure[1], l.horizon[2] * l.exposure[2]).gamma;
            }
            DynamicGI.UpdateEnvironment();
            if (PlayerSettings.colorSpace != ColorSpace.Linear)
                Debug.LogWarning("Photocopy: this project works in gamma colour space, and the place will look harsh. Player Settings > Color Space > Linear puts it right.");
        }

        // ------------------------------------------------------------------------------------ whoever walks

        static Camera Somebody(out Walker walker)
        {
            GameObject body = new GameObject("Walker");
            CharacterController c = body.AddComponent<CharacterController>();
            c.height = 1.75f;
            c.radius = .28f;
            c.center = new Vector3(0, .9f, 0);
            c.stepOffset = .4f;
            c.slopeLimit = 50;
            walker = body.AddComponent<Walker>();
            GameObject head = new GameObject("Eye") { tag = "MainCamera" };
            head.transform.SetParent(body.transform, false);
            head.AddComponent<AudioListener>();
            Camera eye = head.AddComponent<Camera>();
            eye.nearClipPlane = .1f;
            eye.farClipPlane = 60000;
            eye.allowHDR = true;
            walker.eye = eye;
            return eye;
        }

        /// <summary>Bright things pale as they do in the viewer, and shadows reach as far as one looks.</summary>
        static void Look(Camera eye, string home)
        {
            QualitySettings.shadowDistance = Mathf.Max(QualitySettings.shadowDistance, 250);
#if PHOTOCOPY_URP
            if (GraphicsSettings.currentRenderPipeline is UniversalRenderPipelineAsset p)
            {
                SerializedObject o = new SerializedObject(p);
                Raise(o.FindProperty("m_ShadowDistance"), 250);
                Raise(o.FindProperty("m_ShadowCascadeCount"), 4);
                Raise(o.FindProperty("m_MainLightShadowmapResolution"), 4096);
                o.ApplyModifiedPropertiesWithoutUndo();
                eye.GetUniversalAdditionalCameraData().renderPostProcessing = true;
                string path = home + "/Look.asset";
                AssetDatabase.DeleteAsset(path);
                VolumeProfile look = ScriptableObject.CreateInstance<VolumeProfile>();
                AssetDatabase.CreateAsset(look, path);
                Tonemapping film = look.Add<Tonemapping>(true);
                film.mode.Override(TonemappingMode.Neutral);
                ColorAdjustments colour = look.Add<ColorAdjustments>(true);
                colour.saturation.Override(8);
                AssetDatabase.AddObjectToAsset(film, look);
                AssetDatabase.AddObjectToAsset(colour, look);
                Volume v = new GameObject("Look").AddComponent<Volume>();
                v.isGlobal = true;
                v.sharedProfile = look;
            }
#endif
        }

        static void Raise(SerializedProperty p, int least)
        {
            if (p != null && p.propertyType == SerializedPropertyType.Float)
                p.floatValue = Mathf.Max(p.floatValue, least);
            else if (p != null)
                p.intValue = Mathf.Max(p.intValue, least);
        }
    }
}
