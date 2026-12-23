import {
  SunLightShadow
} from "./chunk-UOIXRZD2.js";
import {
  Light,
  Object3D
} from "./chunk-RNPDU522.js";

// viewer/node_modules/three/examples/jsm/lights/SunLight.js
var SunLight = class extends Light {
  /**
   * Constructs a new sun light.
   *
   * @param {(number|Color|string)} [color=0xffffff] - The light's color.
   * @param {number} [intensity=1] - The light's strength/intensity.
   */
  constructor(color, intensity) {
    super(color, intensity);
    this.isSunLight = true;
    this.type = "SunLight";
    this.position.copy(Object3D.DEFAULT_UP);
    this.updateMatrix();
    this.shadow = new SunLightShadow();
  }
  dispose() {
    super.dispose();
    this.shadow.dispose();
  }
  copy(source) {
    super.copy(source);
    this.shadow = source.shadow.clone();
    return this;
  }
  toJSON(meta) {
    const data = super.toJSON(meta);
    data.object.shadow = this.shadow.toJSON();
    return data;
  }
};
export {
  SunLight
};
//# sourceMappingURL=three_addons_lights_SunLight__js.js.map
