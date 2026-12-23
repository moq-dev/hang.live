import type { Broadcast } from "../broadcast";
import type { Camera } from "./camera";
import type { GLContext } from "./context";
import { Meshes } from "./mesh";
import tileVertSource from "./tile.vert";

// A float uniform.
export class Uniform1f {
	#location: WebGLUniformLocation;
	#gl: WebGL2RenderingContext;

	constructor(location: WebGLUniformLocation, gl: WebGL2RenderingContext) {
		this.#location = location;
		this.#gl = gl;
	}

	set(value: number) {
		this.#gl.uniform1f(this.#location, value);
	}
}

// A vec2 uniform.
export class Uniform2f {
	#location: WebGLUniformLocation;
	#gl: WebGL2RenderingContext;

	constructor(location: WebGLUniformLocation, gl: WebGL2RenderingContext) {
		this.#location = location;
		this.#gl = gl;
	}

	set(x: number, y: number) {
		this.#gl.uniform2f(this.#location, x, y);
	}
}

// A vec3 uniform.
export class Uniform3f {
	#location: WebGLUniformLocation;
	#gl: WebGL2RenderingContext;

	constructor(location: WebGLUniformLocation, gl: WebGL2RenderingContext) {
		this.#location = location;
		this.#gl = gl;
	}

	set(x: number, y: number, z: number) {
		this.#gl.uniform3f(this.#location, x, y, z);
	}
}

// A vec4 uniform.
class Uniform4f {
	#location: WebGLUniformLocation;
	#gl: WebGL2RenderingContext;

	constructor(location: WebGLUniformLocation, gl: WebGL2RenderingContext) {
		this.#location = location;
		this.#gl = gl;
	}

	set(x: number, y: number, z: number, w: number) {
		this.#gl.uniform4f(this.#location, x, y, z, w);
	}
}

// An int uniform, which also binds a sampler to a texture unit.
export class Uniform1i {
	#location: WebGLUniformLocation;
	#gl: WebGL2RenderingContext;

	constructor(location: WebGLUniformLocation, gl: WebGL2RenderingContext) {
		this.#location = location;
		this.#gl = gl;
	}

	set(value: number) {
		this.#gl.uniform1i(this.#location, value);
	}
}

// A 4x4 matrix uniform.
class UniformMatrix4fv {
	#location: WebGLUniformLocation;
	#gl: WebGL2RenderingContext;

	constructor(location: WebGLUniformLocation, gl: WebGL2RenderingContext) {
		this.#location = location;
		this.#gl = gl;
	}

	set(value: Float32Array) {
		this.#gl.uniformMatrix4fv(this.#location, false, value);
	}
}

/** Shared vertex program, meshes, and placement/wobble uniforms for every tile renderer. */
export class TileShader {
	readonly program: Shader;
	#meshes: Meshes;
	#u_projection: UniformMatrix4fv;
	#u_bounds: Uniform4f;
	#u_depth: Uniform1f;
	#u_radius: Uniform1f;
	#u_size: Uniform2f;
	#u_opacity: Uniform1f;
	#u_dragPoint: Uniform2f;
	#u_velocity: Uniform2f;
	#u_zoomDeform: Uniform1f;
	#u_zoomCenter: Uniform2f;

	constructor(context: GLContext, fragmentSource: string) {
		this.program = new Shader(context.gl, tileVertSource, fragmentSource);
		this.#u_projection = this.program.createUniformMatrix4fv("u_projection");
		this.#u_bounds = this.program.createUniform4f("u_bounds");
		this.#u_depth = this.program.createUniform1f("u_depth");
		this.#u_radius = this.program.createUniform1f("u_radius");
		this.#u_size = this.program.createUniform2f("u_size");
		this.#u_opacity = this.program.createUniform1f("u_opacity");
		this.#u_dragPoint = this.program.createUniform2f("u_dragPoint");
		this.#u_velocity = this.program.createUniform2f("u_velocity");
		this.#u_zoomDeform = this.program.createUniform1f("u_zoomDeform");
		this.#u_zoomCenter = this.program.createUniform2f("u_zoomCenter");
		this.#meshes = new Meshes(context, this.program.createAttribute("a_position"));
	}

	/** Activate the program and upload the shared tile placement, opacity, and wobble uniforms. */
	begin(
		broadcast: Broadcast,
		camera: Camera,
		maxZ: number,
		props: { expand?: number; depthOffset?: number; opacity?: number } = {},
	) {
		const bounds = broadcast.bounds.peek();
		const expand = props.expand ?? 0;
		const width = bounds.size.x + expand * 2;
		const height = bounds.size.y + expand * 2;

		this.program.use();
		this.#u_projection.set(camera.projection);
		this.#u_bounds.set(bounds.position.x - expand, bounds.position.y - expand, width, height);
		this.#u_depth.set(camera.zToDepth(broadcast.position.peek().z, maxZ) + (props.depthOffset ?? 0));
		this.#u_radius.set(12 * broadcast.zoom.peek());
		this.#u_size.set(width, height);
		this.#u_opacity.set(props.opacity ?? broadcast.opacity);

		const dragPoint = broadcast.dragPoint.peek();
		const zoomCenter = broadcast.zoomCenter.peek();
		const deform = broadcast.deform;
		this.#u_dragPoint.set(dragPoint.x, dragPoint.y);
		this.#u_velocity.set(deform.velocity.x, deform.velocity.y);
		this.#u_zoomDeform.set(deform.zoom);
		this.#u_zoomCenter.set(zoomCenter.x, zoomCenter.y);
	}

	/** Draw the tile using the subdivided grid while wobbling and the plain quad otherwise. */
	draw(broadcast: Broadcast) {
		this.#meshes.draw(broadcast.deform.active);
	}

	close() {
		this.#meshes.close();
		this.program.close();
	}
}

// A compiled and linked shader program.
export class Shader {
	gl: WebGL2RenderingContext;
	program: WebGLProgram;

	constructor(gl: WebGL2RenderingContext, vertexSource: string, fragmentSource: string) {
		this.gl = gl;

		const vertexShader = this.#compileShader(gl.VERTEX_SHADER, vertexSource);
		const fragmentShader = this.#compileShader(gl.FRAGMENT_SHADER, fragmentSource);

		const program = gl.createProgram();
		if (!program) {
			throw new Error("Failed to create shader program");
		}

		gl.attachShader(program, vertexShader);
		gl.attachShader(program, fragmentShader);
		gl.linkProgram(program);

		if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
			const info = gl.getProgramInfoLog(program);
			gl.deleteProgram(program);
			throw new Error(`Shader program link failed: ${info}`);
		}

		this.program = program;

		// Clean up shaders after linking
		gl.deleteShader(vertexShader);
		gl.deleteShader(fragmentShader);
	}

	#compileShader(type: number, source: string): WebGLShader {
		const gl = this.gl;
		const shader = gl.createShader(type);
		if (!shader) {
			throw new Error("Failed to create shader");
		}

		gl.shaderSource(shader, source);
		gl.compileShader(shader);

		if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
			const info = gl.getShaderInfoLog(shader);
			gl.deleteShader(shader);
			throw new Error(`Shader compilation failed: ${info}`);
		}

		return shader;
	}

	use() {
		this.gl.useProgram(this.program);
	}

	#getUniform(name: string): WebGLUniformLocation {
		const loc = this.gl.getUniformLocation(this.program, name);
		if (!loc) {
			throw new Error(`Uniform ${name} not found`);
		}
		return loc;
	}

	#getAttribute(name: string): number {
		const loc = this.gl.getAttribLocation(this.program, name);
		if (loc === -1) {
			throw new Error(`Attribute ${name} not found`);
		}
		return loc;
	}

	// Typed wrapper factory methods
	createUniform1f(name: string): Uniform1f {
		return new Uniform1f(this.#getUniform(name), this.gl);
	}

	createUniform2f(name: string): Uniform2f {
		return new Uniform2f(this.#getUniform(name), this.gl);
	}

	createUniform3f(name: string): Uniform3f {
		return new Uniform3f(this.#getUniform(name), this.gl);
	}

	createUniform4f(name: string): Uniform4f {
		return new Uniform4f(this.#getUniform(name), this.gl);
	}

	createUniform1i(name: string): Uniform1i {
		return new Uniform1i(this.#getUniform(name), this.gl);
	}

	createUniformMatrix4fv(name: string): UniformMatrix4fv {
		return new UniformMatrix4fv(this.#getUniform(name), this.gl);
	}

	/** The location of the vertex attribute `name`. */
	createAttribute(name: string): number {
		return this.#getAttribute(name);
	}

	close() {
		this.gl.deleteProgram(this.program);
	}
}
