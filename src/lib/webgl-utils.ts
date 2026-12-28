function createShader(gl: WebGL2RenderingContext, type: number, src: string): WebGLShader {
    const shader = gl.createShader(type)!;
    gl.shaderSource(shader, src);
    gl.compileShader(shader);
    return shader;
}

export function createProgram(gl: WebGL2RenderingContext, vertSrc: string, fragSrc: string): WebGLProgram | null {
    const program = gl.createProgram();
    if (!program) return null;
    const shaders = [createShader(gl, gl.VERTEX_SHADER, vertSrc), createShader(gl, gl.FRAGMENT_SHADER, fragSrc)];
    for (const shader of shaders) gl.attachShader(program, shader);
    gl.linkProgram(program);
    const linked = gl.getProgramParameter(program, gl.LINK_STATUS);
    if (!linked) console.error(gl.getProgramInfoLog(program), ...shaders.map(shader => gl.getShaderInfoLog(shader)));
    for (const shader of shaders) gl.deleteShader(shader);
    if (linked) return program;

    gl.deleteProgram(program);
    return null;
}
