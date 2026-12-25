// A graphics card that takes everything and draws nothing. It allows what WebGPU promises everywhere and no more, since that is what the
// viewer asks for, and it keeps every pipeline it is given in `__gpu.pipes`, for tests/shaders.mjs to make for real.
(() => {
  const flags = { MAP_READ:1,MAP_WRITE:2,COPY_SRC:4,COPY_DST:8,INDEX:16,VERTEX:32,UNIFORM:64,STORAGE:128,INDIRECT:256,QUERY_RESOLVE:512 };
  globalThis.GPUBufferUsage ??= flags;
  globalThis.GPUTextureUsage ??= { COPY_SRC:1,COPY_DST:2,TEXTURE_BINDING:4,STORAGE_BINDING:8,RENDER_ATTACHMENT:16 };
  globalThis.GPUShaderStage ??= { VERTEX:1,FRAGMENT:2,COMPUTE:4 };
  globalThis.GPUMapMode ??= { READ:1, WRITE:2 };
  const G = (globalThis.__gpu = { pipes: [] });
  const noop = () => {};
  const obj = (o = {}) => new Proxy(o, { get(t, k) { if (k in t) return t[k]; if (k === 'then') return undefined; if (typeof k === 'symbol') return undefined; return noop; } });
  const limits = new Proxy({}, { get(_t, k) { if (typeof k === 'symbol') return undefined;
    const L = { maxTextureDimension2D:8192,maxTextureDimension3D:2048,maxTextureArrayLayers:256,maxBindGroups:4,maxSampledTexturesPerShaderStage:16,maxSamplersPerShaderStage:16,maxStorageBuffersPerShaderStage:8,maxStorageTexturesPerShaderStage:4,maxUniformBuffersPerShaderStage:12,maxUniformBufferBindingSize:65536,maxStorageBufferBindingSize:134217728,maxBufferSize:268435456,maxVertexBuffers:8,maxVertexAttributes:16,maxInterStageShaderVariables:16,minUniformBufferOffsetAlignment:256,minStorageBufferOffsetAlignment:256,maxVertexBufferArrayStride:2048,maxColorAttachments:8,maxColorAttachmentBytesPerSample:32,maxComputeWorkgroupStorageSize:16384,maxComputeInvocationsPerWorkgroup:256,maxComputeWorkgroupSizeX:256,maxComputeWorkgroupSizeY:256,maxComputeWorkgroupSizeZ:64,maxComputeWorkgroupsPerDimension:65535 };
    return L[k]; } });
  const features = new Set(['core-features-and-limits','depth-clip-control','depth32float-stencil8','texture-compression-bc','indirect-first-instance','rg11b10ufloat-renderable','bgra8unorm-storage','float32-filterable','float32-blendable','timestamp-query']);
  const info = { vendor:'apple', architecture:'metal-3', device:'', description:'', isFallbackAdapter:false };
  const texture = (d0) => { const d = { ...d0, size: d0.size }; return ({ destroy: noop, textureBindingViewDimension: undefined, width: d?.size?.width ?? d?.size?.[0] ?? 1, height: d?.size?.height ?? d?.size?.[1] ?? 1, depthOrArrayLayers: d?.size?.depthOrArrayLayers ?? 1, mipLevelCount: d?.mipLevelCount ?? 1, sampleCount: d?.sampleCount ?? 1, dimension: d?.dimension ?? '2d', format: d?.format, usage: d?.usage, label: d?.label, createView: () => obj({ isView: true }) }); };
  const pass = () => obj();
  const stage = (s) => s && { ...s, module: s.module.code };
  const keep = (d) => {
    // (three.js fills the same descriptors again and again, so what is in them is written down at once)
    const groups = d.layout === 'auto' ? null : d.layout.groups.map((g) => JSON.parse(g));
    G.pipes.push(JSON.stringify({ ...d, layout: groups, vertex: stage(d.vertex), fragment: stage(d.fragment), compute: stage(d.compute) }));
    return obj({ d, getBindGroupLayout: () => obj() });
  };
  const device = () => { const dev = obj({
    features, limits, adapterInfo: info, lost: new Promise(noop), label: '',
    queue: obj({ onSubmittedWorkDone: () => Promise.resolve(), writeBuffer: () => { }, writeTexture: () => { }, }),
    createBuffer: (d) => { const size = d.size, usage = d.usage; let ab = null; return obj({ size, usage, mapState: 'unmapped', getMappedRange: (o = 0, s) => (ab ??= new ArrayBuffer(size), s === undefined && o === 0 ? ab : ab), mapAsync: () => Promise.resolve(), unmap: noop }); },
    createTexture: texture, createSampler: () => obj(), createBindGroupLayout: (d) => obj({ entries: JSON.stringify(d.entries) }), createBindGroup: (d) => obj({ d }), createPipelineLayout: (d) => obj({ groups: d.bindGroupLayouts.map((g) => g.entries) }),
    createShaderModule: (d) => { return obj({ code: d.code, getCompilationInfo: () => Promise.resolve({ messages: [] }) }); },
    createRenderPipeline: keep, createComputePipeline: keep,
    createRenderPipelineAsync: (d) => Promise.resolve(keep(d)), createComputePipelineAsync: (d) => Promise.resolve(keep(d)),
    createCommandEncoder: () => obj({ beginRenderPass: pass, beginComputePass: pass, finish: () => obj() }), createRenderBundleEncoder: () => obj({ finish: () => obj() }),
    createQuerySet: () => obj({ count: 2 }), importExternalTexture: () => obj(), popErrorScope: () => Promise.resolve(null), pushErrorScope: noop,
    addEventListener: noop, removeEventListener: noop, destroy: noop }); return dev; };
  const adapter = () => obj({ features, limits, info, isFallbackAdapter: false, requestAdapterInfo: () => Promise.resolve(info), requestDevice: () => Promise.resolve(device()) });
  Object.defineProperty(navigator, 'gpu', { configurable: true, value: { wgslLanguageFeatures: new Set(), getPreferredCanvasFormat: () => 'bgra8unorm', requestAdapter: () => Promise.resolve(adapter()) } });
  const get = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function (t, o) { if (t === 'webgpu') { const c = this; return (c.__wg ??= obj({ canvas: c, configure: noop, unconfigure: noop, getConfiguration: () => ({}), getCurrentTexture: () => texture({ size: [c.width, c.height], format: 'bgra8unorm' }) })); } return get.call(this, t, o); };
  if (globalThis.OffscreenCanvas) { const g2 = OffscreenCanvas.prototype.getContext; OffscreenCanvas.prototype.getContext = function (t, o) { return t === 'webgpu' ? null : g2.call(this, t, o); }; }
})();
