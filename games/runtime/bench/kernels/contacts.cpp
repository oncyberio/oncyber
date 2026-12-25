// Independent kernels over prepacked integer columns. Bounds in README.md.
constexpr unsigned capacity = 4096;
alignas(16) static int data[4 * capacity];
alignas(16) static unsigned char hits[capacity];

extern "C" {
int *input() { return data; }
unsigned char *output() { return hits; }

int near(int x, int z) {
    return unsigned(x * x) + unsigned(z * z) < 700 * 700;
}

int swept(int x, int z, int u, int v) {
    if (x <= -1200 || x >= 1200 || z <= -1200 || z >= 1200)
        return 0;
    const int projection = -(x * u + z * v);
    if (projection <= 0) return near(x, z);
    const int length2 = u * u + v * v;
    if (projection >= length2) return near(x + u, z + v);
    const long long area = x * v - z * u;
    return area * area < 700LL * 700 * length2;
}

void many_near(unsigned offset, unsigned n) {
    if (n > capacity || offset > 4 * capacity - 2 * n) return;
    const int *a = data + offset;
    for (unsigned i = 0; i < n; ++i)
        hits[i] = near(a[i], a[n + i]);
}

void many_swept(unsigned offset, unsigned n) {
    if (n > capacity || offset > 4 * capacity - 4 * n) return;
    const int *a = data + offset;
    for (unsigned i = 0; i < n; ++i)
        hits[i] = swept(a[i], a[n + i], a[2 * n + i], a[3 * n + i]);
}
}
