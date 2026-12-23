// Water with small waves that run with the wind, deep where one looks down into it and a mirror farther off.
shader_type spatial;
render_mode cull_disabled;

uniform sampler2D waves : repeat_enable, filter_linear_mipmap_anisotropic, hint_normal;
uniform vec3 deep : source_color = vec3(0.10, 0.20, 0.22);
varying vec3 at;

void vertex() {
	at = (MODEL_MATRIX * vec4(VERTEX, 1.0)).xyz;
}

void fragment() {
	float far = clamp(length(VERTEX) / 900.0, 0.0, 1.0);
	vec2 p = at.xz;
	vec3 n = texture(waves, p / 3.1 + TIME * vec2(0.030, 0.021)).xyz + texture(waves, p / 11.0 - TIME * vec2(0.011, 0.017)).xyz + texture(waves, p / 47.0 + TIME * vec2(0.004, -0.003)).xyz;
	vec2 tilt = (n.xy / 3.0 * 2.0 - 1.0) * mix(0.32, 0.10, far);
	NORMAL = normalize((VIEW_MATRIX * vec4(normalize(vec3(tilt.x, 1.0, tilt.y)), 0.0)).xyz);
	ALBEDO = deep * 0.35;
	ROUGHNESS = mix(0.04, 0.22, far);
	SPECULAR = 0.5;
}
