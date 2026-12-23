using UnityEngine;
#if PHOTOCOPY_INPUT && ENABLE_INPUT_SYSTEM
using UnityEngine.InputSystem;
#endif

namespace Photocopy
{
    /// <summary>The few keys that are needed, by whichever of Unity's two ways of reading them the project has switched on.</summary>
    static class Keys
    {
#if PHOTOCOPY_INPUT && ENABLE_INPUT_SYSTEM
        static float Down(Key k)
        {
            return Keyboard.current != null && Keyboard.current[k].isPressed ? 1 : 0;
        }

        static bool Struck(Key k)
        {
            return Keyboard.current != null && Keyboard.current[k].wasPressedThisFrame;
        }

        public static Vector3 Go => new Vector3(Down(Key.D) - Down(Key.A), Down(Key.E) - Down(Key.Q), Down(Key.W) - Down(Key.S));
        public static bool Run => Down(Key.LeftShift) > 0;
        public static bool Jump => Down(Key.Space) > 0;
        public static bool Fly => Struck(Key.F);
        public static bool Leave => Struck(Key.Escape);
        public static bool Click => Mouse.current != null && Mouse.current.leftButton.wasPressedThisFrame;
        public static Vector2 Look => Mouse.current != null ? Mouse.current.delta.ReadValue() : Vector2.zero;

        public static bool Hit(int i)
        {
            return Struck(Key.Digit1 + i);
        }

        public static bool HitPhoto()
        {
            return Struck(Key.C);
        }
#else
        static float Down(KeyCode k)
        {
            return Input.GetKey(k) ? 1 : 0;
        }

        public static Vector3 Go => new Vector3(Down(KeyCode.D) - Down(KeyCode.A), Down(KeyCode.E) - Down(KeyCode.Q), Down(KeyCode.W) - Down(KeyCode.S));
        public static bool Run => Down(KeyCode.LeftShift) > 0;
        public static bool Jump => Down(KeyCode.Space) > 0;
        public static bool Fly => Input.GetKeyDown(KeyCode.F);
        public static bool Leave => Input.GetKeyDown(KeyCode.Escape);
        public static bool Click => Input.GetMouseButtonDown(0);
        public static Vector2 Look => new Vector2(Input.GetAxisRaw("Mouse X"), Input.GetAxisRaw("Mouse Y")) * 20;

        public static bool Hit(int i)
        {
            return Input.GetKeyDown(KeyCode.Alpha1 + i);
        }

        public static bool HitPhoto()
        {
            return Input.GetKeyDown(KeyCode.C);
        }
#endif
    }
}
