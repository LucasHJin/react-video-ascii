// the first area that touches the box around center, or -1
int findArea(vec2 center, vec2 halfSize) {
    for (int i = 0; i < u_areaCount; i++) {
        vec4 area = u_areas[i];
        if (all(greaterThan(center + halfSize, area.xy)) && all(lessThan(center - halfSize, area.zw))) return i;
    }
    return -1;
}
