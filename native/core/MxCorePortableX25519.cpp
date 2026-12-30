#include "MxCorePortableX25519.hpp"

#include <cstring>

namespace mx::core::portable {

namespace {

using Fe = int64_t[16];

inline void feCopy(Fe out, const Fe in) { std::memcpy(out, in, sizeof(Fe)); }

inline void feAdd(Fe o, const Fe a, const Fe b) {
    for (int i = 0; i < 16; ++i) o[i] = a[i] + b[i];
}

inline void feSub(Fe o, const Fe a, const Fe b) {
    for (int i = 0; i < 16; ++i) o[i] = a[i] - b[i];
}

inline void feCarry(Fe o) {
    for (int i = 0; i < 16; ++i) {
        o[i] += (1LL << 16);
        const int64_t c = o[i] >> 16;
        o[(i + 1) * (i < 15)] += c - 1 + 37 * (c - 1) * (i == 15);
        o[i] -= c << 16;
    }
}

inline void feSwap(Fe p, Fe q, int64_t bit) {
    const int64_t c = ~(bit - 1);
    for (int i = 0; i < 16; ++i) {
        const int64_t t = c & (p[i] ^ q[i]);
        p[i] ^= t;
        q[i] ^= t;
    }
}

void feMul(Fe o, const Fe a, const Fe b) {
    int64_t t[31]{};
    for (int i = 0; i < 16; ++i) {
        for (int j = 0; j < 16; ++j) t[i + j] += a[i] * b[j];
    }
    for (int i = 0; i < 15; ++i) t[i] += 38 * t[i + 16];
    for (int i = 0; i < 16; ++i) o[i] = t[i];
    feCarry(o);
    feCarry(o);
}

void feInv(Fe o, const Fe i) {
    Fe c;
    feCopy(c, i);
    for (int a = 253; a >= 0; --a) {
        feMul(c, c, c);
        if (a != 2 && a != 4) feMul(c, c, i);
    }
    feCopy(o, c);
}

void feUnpack(Fe o, const uint8_t n[32]) {
    for (int i = 0; i < 16; ++i) {
        o[i] = static_cast<int64_t>(n[2 * i]) + (static_cast<int64_t>(n[2 * i + 1]) << 8);
    }
    o[15] &= 0x7fff;
}

void fePack(uint8_t o[32], const Fe n) {
    Fe m, t;
    feCopy(t, n);
    feCarry(t);
    feCarry(t);
    feCarry(t);
    for (int j = 0; j < 2; ++j) {
        m[0] = t[0] - 0xffed;
        for (int i = 1; i < 15; ++i) {
            m[i] = t[i] - 0xffff - ((m[i - 1] >> 16) & 1);
            m[i - 1] &= 0xffff;
        }
        m[15] = t[15] - 0x7fff - ((m[14] >> 16) & 1);
        const int64_t b = (m[15] >> 16) & 1;
        m[14] &= 0xffff;
        feSwap(t, m, 1 - b);
    }
    for (int i = 0; i < 16; ++i) {
        o[2 * i] = static_cast<uint8_t>(t[i] & 0xff);
        o[2 * i + 1] = static_cast<uint8_t>(t[i] >> 8);
    }
}

} // namespace

void x25519ScalarMult(const uint8_t scalar[32], const uint8_t point[32], uint8_t out[32]) {
    static const Fe k121665 = {0xDB41, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0};
    uint8_t z[32];
    std::memcpy(z, scalar, 32);
    z[0] &= 248;
    z[31] = static_cast<uint8_t>((z[31] & 127) | 64);

    Fe x, a{}, b{}, c{}, d{}, e, f;
    feUnpack(x, point);
    a[0] = 1;
    d[0] = 1;
    feCopy(b, x);

    for (int i = 254; i >= 0; --i) {
        const int64_t bit = (z[i >> 3] >> (i & 7)) & 1;
        feSwap(a, b, bit);
        feSwap(c, d, bit);
        feAdd(e, a, c);
        feSub(a, a, c);
        feAdd(c, b, d);
        feSub(b, b, d);
        feMul(d, e, e);
        feMul(f, a, a);
        feMul(a, c, a);
        feMul(c, b, e);
        feAdd(e, a, c);
        feSub(a, a, c);
        feMul(b, a, a);
        feSub(c, d, f);
        feMul(a, c, k121665);
        feAdd(a, a, d);
        feMul(c, c, a);
        feMul(a, d, f);
        feMul(d, b, x);
        feMul(b, e, e);
        feSwap(a, b, bit);
        feSwap(c, d, bit);
    }
    feInv(c, c);
    feMul(a, a, c);
    fePack(out, a);
}

void x25519PublicFromPrivate(const uint8_t priv[32], uint8_t pubOut[32]) {
    uint8_t base[32]{};
    base[0] = 9;
    x25519ScalarMult(priv, base, pubOut);
}

} // namespace mx::core::portable
