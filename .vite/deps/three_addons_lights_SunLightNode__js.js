import {
  sunShadow
} from "./chunk-5MNEMMFO.js";
import {
  cameraViewMatrix,
  lightPosition
} from "./chunk-ENJCBPYL.js";
import {
  AnalyticLightNode
} from "./chunk-W6XL5IC2.js";
import "./chunk-RNPDU522.js";

// viewer/node_modules/three/examples/jsm/lights/SunLightNode.js
var SunLightNode = class extends AnalyticLightNode {
  static get type() {
    return "SunLightNode";
  }
  /**
   * Constructs a new sun light node.
   *
   * @param {?SunLight} [light=null] - The sun light source.
   */
  constructor(light = null) {
    super(light);
  }
  /**
   * Overwritten to setup the cascaded shadows of sun lights.
   *
   * @return {SunShadowNode} The created shadow node.
   */
  setupShadowNode() {
    return sunShadow(this.light);
  }
  setupDirect() {
    const lightColor = this.colorNode;
    const lightDirection = cameraViewMatrix.transformDirection(lightPosition(this.light));
    return { lightDirection, lightColor };
  }
};
export {
  SunLightNode
};
//# sourceMappingURL=three_addons_lights_SunLightNode__js.js.map
