vec3 rgb2hsl(vec3 c) {
    float maxC = max(c.r, max(c.g, c.b));
    float minC = min(c.r, min(c.g, c.b));
    float l = (maxC + minC) * 0.5;
    float d = maxC - minC;
    float h = 0.0, s = 0.0;
    if (d > 0.0) {
        s = d / (1.0 - abs(2.0 * l - 1.0));
        if (maxC == c.r) h = mod((c.g - c.b) / d, 6.0) / 6.0;
        else if (maxC == c.g) h = ((c.b - c.r) / d + 2.0) / 6.0;
        else h = ((c.r - c.g) / d + 4.0) / 6.0;
    }
    return vec3(h, s, l);
}

vec3 hsl2rgb(vec3 c) {
    float h = c.x, s = c.y, l = c.z;
    float a = s * (1.0 - abs(2.0 * l - 1.0));
    vec3 rgb = clamp(abs(mod(h * 6.0 + vec3(0.0, 4.0, 2.0), 6.0) - 3.0) - 1.0, 0.0, 1.0);
    return l + a * (rgb - 0.5);
}

vec3 adjustColor(vec3 color) {
    if (u_brightness == 1.0 && u_saturation == 1.0) return color;
    vec3 hsl = rgb2hsl(color);
    hsl.z = clamp(hsl.z * u_brightness, 0.0, 1.0);
    hsl.y = clamp(hsl.y * u_saturation, 0.0, 1.0);
    return hsl2rgb(hsl);
}

// averages have to be taken of light, not of gamma-encoded values
vec3 toLinear(vec3 c) {
    return mix(c / 12.92, pow((c + 0.055) / 1.055, vec3(2.4)), step(0.04045, c));
}

vec3 toGamma(vec3 c) {
    return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
}
