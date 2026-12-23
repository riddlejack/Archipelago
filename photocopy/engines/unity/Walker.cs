using UnityEngine;

namespace Photocopy
{
    /// <summary>Somebody on foot, who can also fly.</summary>
    [RequireComponent(typeof(CharacterController))]
    public class Walker : MonoBehaviour
    {
        public Camera eye;
        public float walk = 1.6f;
        public float run = 6;
        public float tall = 1.65f;

        CharacterController body;
        Vector2 turn;
        Vector3 pace;
        bool flying, bent;

        void Awake()
        {
            body = GetComponent<CharacterController>();
        }

        /// <summary>Stand where a photo was taken and look through its lens, which may look through a point off its middle.</summary>
        public void Stand(Facts.Stand s)
        {
            if (body != null)
                body.enabled = false;
            Quaternion look = Quaternion.LookRotation(Facts.Point(s.ahead), Facts.Point(s.above));
            transform.position = Facts.Point(s.at) - Vector3.up * tall;
            Vector3 e = look.eulerAngles;
            turn = new Vector2(e.y, Mathf.DeltaAngle(0, e.x));
            transform.rotation = Quaternion.Euler(0, turn.x, 0);
            eye.transform.localPosition = Vector3.up * tall;
            eye.transform.rotation = look;
            eye.fieldOfView = s.vfov;
            eye.ResetProjectionMatrix();
            bent = s.shift[0] != 0 || s.shift[1] != 0;
            if (bent)
            {
                Matrix4x4 m = eye.projectionMatrix;
                m.m02 = -2 * s.shift[0] * (s.width / s.height) / eye.aspect;
                m.m12 = 2 * s.shift[1];
                eye.projectionMatrix = m;
            }
            pace = Vector3.zero;
            flying = true; // the photo's height is kept until the first step
            if (body != null)
                body.enabled = true;
        }

        void Update()
        {
            if (Keys.Click)
                Cursor.lockState = CursorLockMode.Locked;
            if (Keys.Leave)
                Cursor.lockState = CursorLockMode.None;
            if (Cursor.lockState == CursorLockMode.Locked && Keys.Look != Vector2.zero)
            {
                turn.x += Keys.Look.x * .1f;
                turn.y = Mathf.Clamp(turn.y - Keys.Look.y * .1f, -86, 86);
                transform.rotation = Quaternion.Euler(0, turn.x, 0);
                eye.transform.localRotation = Quaternion.Euler(turn.y, 0, 0);
            }
            Vector3 go = Keys.Go;
            Vector3 flat = new Vector3(go.x, 0, go.z).normalized;
            if (Keys.Fly)
                flying = !flying;
            else if (flying && flat != Vector3.zero && Physics.Raycast(transform.position + Vector3.up * .5f, Vector3.down, 2))
                flying = false;
            if (bent && go != Vector3.zero)
            {
                eye.ResetProjectionMatrix(); // the photo's own lens is only for the photo's own spot
                bent = false;
            }
            float fast = Keys.Run ? run : walk;
            if (flying)
                pace = (eye.transform.rotation * flat + Vector3.up * go.y) * fast * 6;
            else
            {
                Vector3 way = Vector3.MoveTowards(new Vector3(pace.x, 0, pace.z), transform.rotation * flat * fast, 20 * Time.deltaTime);
                float fall = body.isGrounded ? (Keys.Jump ? 3.6f : -1) : pace.y - 9.81f * Time.deltaTime;
                pace = new Vector3(way.x, fall, way.z);
            }
            body.Move(pace * Time.deltaTime);
        }
    }
}
