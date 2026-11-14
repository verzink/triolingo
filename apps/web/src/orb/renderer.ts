import type { OrbFrame } from "./scene";
import { fragmentSource, vertexSource } from "./shader";

export type OrbRenderer = {
  draw(frame: OrbFrame): void;
  restore(): void;
  dispose(): void;
  release(): void;
};

type Program = {
  program: WebGLProgram;
  vertexArray: WebGLVertexArrayObject;
  resolution: WebGLUniformLocation | null;
  zoom: WebGLUniformLocation | null;
  vectors: [Exclude<keyof OrbFrame, "zoom">, WebGLUniformLocation | null][];
};

const vectorUniforms = [
  ["shell", "uShell"],
  ["shellWidth", "uShellWidth"],
  ["shellShape", "uShellShape"],
  ["ribbon", "uRibbon"],
  ["ribbonLook", "uRibbonLook"],
  ["wave", "uWave"],
  ["midline", "uMidline"],
  ["core", "uCore"],
  ["light", "uLight"],
  ["glow", "uGlow"],
] as const;

// jsdom has no WebGL at all; checking first also keeps it from logging "not implemented".
export const webglSupported = typeof WebGL2RenderingContext !== "undefined";

function link(gl: WebGL2RenderingContext): Program | null {
  const program = gl.createProgram();
  for (const [type, source] of [
    [gl.VERTEX_SHADER, vertexSource],
    [gl.FRAGMENT_SHADER, fragmentSource],
  ] as const) {
    const shader = gl.createShader(type);
    if (shader === null) {
      return null;
    }
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
    gl.deleteShader(shader);
  }
  gl.linkProgram(program);
  if (gl.getProgramParameter(program, gl.LINK_STATUS) !== true) {
    gl.deleteProgram(program);
    return null;
  }
  return {
    program,
    vertexArray: gl.createVertexArray(),
    resolution: gl.getUniformLocation(program, "uResolution"),
    zoom: gl.getUniformLocation(program, "uZoom"),
    vectors: vectorUniforms.map(([key, name]) => [key, gl.getUniformLocation(program, name)]),
  };
}

export function createOrbRenderer(canvas: HTMLCanvasElement): OrbRenderer | null {
  const gl = canvas.getContext("webgl2", {
    alpha: true,
    premultipliedAlpha: true,
    antialias: false,
    depth: false,
    stencil: false,
    powerPreference: "low-power",
  });
  if (gl === null) {
    return null;
  }
  let linked = link(gl);
  if (linked === null) {
    return null;
  }

  return {
    draw(frame) {
      if (linked === null || gl.isContextLost()) {
        return;
      }
      gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight);
      gl.useProgram(linked.program);
      gl.bindVertexArray(linked.vertexArray);
      gl.uniform2f(linked.resolution, gl.drawingBufferWidth, gl.drawingBufferHeight);
      gl.uniform1f(linked.zoom, frame.zoom);
      for (const [key, location] of linked.vectors) {
        gl.uniform4fv(location, frame[key]);
      }
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    },
    restore() {
      linked = link(gl);
    },
    dispose() {
      if (linked !== null && !gl.isContextLost()) {
        gl.deleteProgram(linked.program);
        gl.deleteVertexArray(linked.vertexArray);
      }
      linked = null;
    },
    release() {
      gl.getExtension("WEBGL_lose_context")?.loseContext();
    },
  };
}
