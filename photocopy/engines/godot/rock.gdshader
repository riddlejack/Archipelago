// A rock face as it was taken, and over it, for whoever stands near, the stone itself out of the library: a square of a metre or two and one of a hand or two.
shader_type spatial;
render_mode cull_disabled;

uniform sampler2D colour : source_color, filter_linear_mipmap_anisotropic;
uniform sampler2D relief : hint_normal, filter_linear_mipmap_anisotropic;
uniform sampler2D dull : hint_default_white, filter_linear_mipmap;
uniform float rough = 1.0;
uniform sampler2D share_1 : source_color, repeat_enable, filter_linear_mipmap_anisotropic; // of the most that a spot is brighter than usual
uniform sampler2D relief_1 : hint_normal, repeat_enable, filter_linear_mipmap_anisotropic;
uniform sampler2D share_2 : source_color, repeat_enable, filter_linear_mipmap_anisotropic;
uniform sampler2D relief_2 : hint_normal, repeat_enable, filter_linear_mipmap_anisotropic;
uniform vec2 metres = vec2(2.0, 0.3);
uniform vec2 most = vec2(0.0); // none: no such stone

vec3 facing(vec3 c) {
	vec2 n = c.xy * 2.0 - 1.0;
	return vec3(n, sqrt(max(1.0 - dot(n, n), 0.0)));
}

void fragment() {
	vec3 n = facing(texture(relief, UV).xyz);
	vec3 way = TANGENT * n.x + BINORMAL * n.y + NORMAL * n.z;
	vec3 c = texture(colour, UV).rgb;
	// which way the stone's own pictures run over the face
	vec3 px = dFdx(VERTEX), py = dFdy(VERTEX);
	vec2 ux = dFdx(UV2), uy = dFdy(UV2);
	float turn = sign(ux.x * uy.y - uy.x * ux.y);
	vec3 along = (px * uy.y - py * ux.y) * turn, down = (py * ux.x - px * uy.x) * turn;
	along /= max(length(along), 1e-9);
	down /= max(length(down), 1e-9);
	vec2 near = (1.0 - smoothstep(metres * 8.0, metres * 25.0, vec2(length(VERTEX)))) * step(vec2(1e-6), most);
	vec3 a = facing(texture(relief_1, UV2 / metres.x).xyz) * near.x, b = facing(texture(relief_2, UV2 / metres.y).xyz) * near.y;
	c *= mix(vec3(1.0), texture(share_1, UV2 / metres.x).rgb * most.x, near.x);
	c *= mix(vec3(1.0), texture(share_2, UV2 / metres.y).rgb * most.y, near.y);
	NORMAL = normalize(way + along * (a.x + b.x) - down * (a.y + b.y));
	ALBEDO = c;
	ROUGHNESS = texture(dull, UV).g * rough;
	SPECULAR = 0.3;
}
