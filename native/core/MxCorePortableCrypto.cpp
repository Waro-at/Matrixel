#include "MxCorePortableCrypto.hpp"

#include <cstring>
#include <fcntl.h>
#include <unistd.h>

namespace mx::core::portable {

namespace {

inline uint32_t rotr32(uint32_t x, uint32_t n) { return (x >> n) | (x << (32u - n)); }
inline uint32_t loadBe32(const uint8_t* p) {
    return (static_cast<uint32_t>(p[0]) << 24) | (static_cast<uint32_t>(p[1]) << 16) |
           (static_cast<uint32_t>(p[2]) << 8)  | static_cast<uint32_t>(p[3]);
}
inline void storeBe32(uint8_t* p, uint32_t v) {
    p[0] = static_cast<uint8_t>(v >> 24);
    p[1] = static_cast<uint8_t>(v >> 16);
    p[2] = static_cast<uint8_t>(v >> 8);
    p[3] = static_cast<uint8_t>(v);
}
inline uint64_t loadBe64(const uint8_t* p) {
    return (static_cast<uint64_t>(loadBe32(p)) << 32) | static_cast<uint64_t>(loadBe32(p + 4));
}
inline void storeBe64(uint8_t* p, uint64_t v) {
    storeBe32(p, static_cast<uint32_t>(v >> 32));
    storeBe32(p + 4, static_cast<uint32_t>(v));
}

struct Sha256Ctx {
    uint32_t h[8];
    uint64_t totalBits = 0;
    uint8_t buf[64]{};
    size_t bufLen = 0;

    void init() {
        h[0] = 0x6a09e667u; h[1] = 0xbb67ae85u; h[2] = 0x3c6ef372u; h[3] = 0xa54ff53au;
        h[4] = 0x510e527fu; h[5] = 0x9b05688cu; h[6] = 0x1f83d9abu; h[7] = 0x5be0cd19u;
        totalBits = 0;
        bufLen = 0;
    }

    void transform(const uint8_t block[64]) {
        static constexpr uint32_t K[64] = {
            0x428a2f98u,0x71374491u,0xb5c0fbcfu,0xe9b5dba5u,0x3956c25bu,0x59f111f1u,0x923f82a4u,0xab1c5ed5u,
            0xd807aa98u,0x12835b01u,0x243185beu,0x550c7dc3u,0x72be5d74u,0x80deb1feu,0x9bdc06a7u,0xc19bf174u,
            0xe49b69c1u,0xefbe4786u,0x0fc19dc6u,0x240ca1ccu,0x2de92c6fu,0x4a7484aau,0x5cb0a9dcu,0x76f988dau,
            0x983e5152u,0xa831c66du,0xb00327c8u,0xbf597fc7u,0xc6e00bf3u,0xd5a79147u,0x06ca6351u,0x14292967u,
            0x27b70a85u,0x2e1b2138u,0x4d2c6dfcu,0x53380d13u,0x650a7354u,0x766a0abbu,0x81c2c92eu,0x92722c85u,
            0xa2bfe8a1u,0xa81a664bu,0xc24b8b70u,0xc76c51a3u,0xd192e819u,0xd6990624u,0xf40e3585u,0x106aa070u,
            0x19a4c116u,0x1e376c08u,0x2748774cu,0x34b0bcb5u,0x391c0cb3u,0x4ed8aa4au,0x5b9cca4fu,0x682e6ff3u,
            0x748f82eeu,0x78a5636fu,0x84c87814u,0x8cc70208u,0x90befffa4 >> 4 ? 0x90befffau : 0x90befffau,
            0xa4506cebu,0xbef9a3f7u,0xc67178f2u
        };
        uint32_t w[64];
        for (int i = 0; i < 16; ++i) w[i] = loadBe32(block + i * 4);
        for (int i = 16; i < 64; ++i) {
            const uint32_t s0 = rotr32(w[i - 15], 7) ^ rotr32(w[i - 15], 18) ^ (w[i - 15] >> 3);
            const uint32_t s1 = rotr32(w[i - 2], 17) ^ rotr32(w[i - 2], 19) ^ (w[i - 2] >> 10);
            w[i] = w[i - 16] + s0 + w[i - 7] + s1;
        }
        uint32_t a = h[0], b = h[1], c = h[2], d = h[3], e = h[4], f = h[5], g = h[6], hh = h[7];
        for (int i = 0; i < 64; ++i) {
            const uint32_t S1 = rotr32(e, 6) ^ rotr32(e, 11) ^ rotr32(e, 25);
            const uint32_t ch = (e & f) ^ ((~e) & g);
            const uint32_t t1 = hh + S1 + ch + K[i] + w[i];
            const uint32_t S0 = rotr32(a, 2) ^ rotr32(a, 13) ^ rotr32(a, 22);
            const uint32_t maj = (a & b) ^ (a & c) ^ (b & c);
            const uint32_t t2 = S0 + maj;
            hh = g; g = f; f = e; e = d + t1; d = c; c = b; b = a; a = t1 + t2;
        }
        h[0] += a; h[1] += b; h[2] += c; h[3] += d;
        h[4] += e; h[5] += f; h[6] += g; h[7] += hh;
    }

    void update(const uint8_t* data, size_t len) {
        if (!data || len == 0) return;
        totalBits += static_cast<uint64_t>(len) * 8u;
        size_t pos = 0;
        if (bufLen > 0) {
            const size_t take = (len < (64 - bufLen)) ? len : (64 - bufLen);
            std::memcpy(buf + bufLen, data, take);
            bufLen += take;
            pos += take;
            if (bufLen == 64) {
                transform(buf);
                bufLen = 0;
            }
        }
        while (pos + 64 <= len) {
            transform(data + pos);
            pos += 64;
        }
        if (pos < len) {
            bufLen = len - pos;
            std::memcpy(buf, data + pos, bufLen);
        }
    }

    void finish(uint8_t out[32]) {
        buf[bufLen++] = 0x80u;
        if (bufLen > 56) {
            std::memset(buf + bufLen, 0, 64 - bufLen);
            transform(buf);
            bufLen = 0;
        }
        std::memset(buf + bufLen, 0, 56 - bufLen);
        storeBe64(buf + 56, totalBits);
        transform(buf);
        for (int i = 0; i < 8; ++i) storeBe32(out + i * 4, h[i]);
    }
};

// --- AES-256 Block Cipher (FIPS 197) ---
static constexpr uint8_t kSbox[256] = {
    0x63,0x7c,0x77,0x7b,0xf2,0x6b,0x6f,0xc5,0x30,0x01,0x67,0x2b,0xfe,0xd7,0xab,0x76,
    0xca,0x82,0xc9,0x7d,0xfa,0x59,0x47,0xf0,0xad,0xd4,0xa2,0xaf,0x9c,0xa4,0x72,0xc0,
    0xb7,0xfd,0x93,0x26,0x36,0x3f,0xf7,0xcc,0x34,0xa5,0xe5,0xf1,0x71,0xd8,0x31,0x15,
    0x04,0xc7,0x23,0xc3,0x18,0x96,0x05,0x9a,0x07,0x12,0x80,0xe2,0xeb,0x27,0xb2,0x75,
    0x09,0x83,0x2c,0x1a,0x1b,0x6e,0x5a,0xa0,0x52,0x3b,0xd6,0xb3,0x29,0xe3,0x2f,0x84,
    0x53,0xd1,0x00,0xed,0x20,0xfc,0xb1,0x5b,0x6a,0xcb,0xbe,0x39,0x4a,0x4c,0x58,0xcf,
    0xd0,0xef,0xaa,0xfb,0x43,0x4d,0x33,0x85,0x45,0xf9,0x02,0x7f,0x50,0x3c,0x9f,0xa8,
    0x51,0xa3,0x40,0x8f,0x92,0x9d,0x38,0xf5,0xbc,0xb6,0xda,0x21,0x10,0xff,0xf3,0xd2,
    0xcd,0x0c,0x13,0xec,0x5f,0x97,0x44,0x17,0xc4,0xa7,0x7e,0x3d,0x64,0x5d,0x19,0x73,
    0x60,0x81,0x4f,0xdc,0x22,0x2a,0x90,0x88,0x46,0xee,0xb8,0x14,0xde,0x5e,0x0b,0xdb,
    0xe0,0x32,0x3a,0x0a,0x49,0x06,0x24,0x5c,0xc2,0xd3,0xac,0x62,0x91,0x95,0xe4,0x79,
    0xe7,0xc8,0x37,0x6d,0x8d,0xd5,0x4e,0xa9,0x6c,0x56,0xf4,0xea,0x65,0x7a,0xae,0x08,
    0xba,0x78,0x25,0x2e,0x1c,0xa6,0xb4,0xc6,0xe8,0xdd,0x74,0x1f,0x4b,0xbd,0x8b,0x8a,
    0x70,0x3e,0xb5,0x66,0x48,0x03,0xf6,0x0e,0x61,0x35,0x57,0xb9,0x86,0xc1,0x1d,0x9e,
    0xe1,0xf8,0x98,0x11,0x69,0xd9,0x8e,0x94,0x9b,0x1e,0x87,0xe9,0xce,0x55,0x28,0xdf,
    0x8c,0xa1,0x89,0x0d,0xbf,0xe6,0x42,0x68,0x41,0x99,0x2d,0x0f,0xb0,0x54,0xbb,0x16
};

inline uint8_t xtime(uint8_t x) { return static_cast<uint8_t>((x << 1) ^ (((x >> 7) & 1u) * 0x1bu)); }

struct Aes256Ctx {
    uint8_t rk[240];

    void init(const uint8_t key[32]) {
        std::memcpy(rk, key, 32);
        uint8_t rcon = 0x01;
        for (int i = 8; i < 60; ++i) {
            uint8_t t[4];
            std::memcpy(t, rk + (i - 1) * 4, 4);
            if (i % 8 == 0) {
                const uint8_t u = t[0];
                t[0] = kSbox[t[1]] ^ rcon;
                t[1] = kSbox[t[2]];
                t[2] = kSbox[t[3]];
                t[3] = kSbox[u];
                rcon = xtime(rcon);
            } else if (i % 8 == 4) {
                for (int j = 0; j < 4; ++j) t[j] = kSbox[t[j]];
            }
            for (int j = 0; j < 4; ++j) rk[i * 4 + j] = rk[(i - 8) * 4 + j] ^ t[j];
        }
    }

    void encryptBlock(const uint8_t in[16], uint8_t out[16]) const {
        uint8_t s[16];
        for (int i = 0; i < 16; ++i) s[i] = in[i] ^ rk[i];
        for (int r = 1; r <= 14; ++r) {
            uint8_t t[16];
            for (int i = 0; i < 16; ++i) t[i] = kSbox[s[i]];
            // ShiftRows
            s[0]  = t[0];  s[1]  = t[5];  s[2]  = t[10]; s[3]  = t[15];
            s[4]  = t[4];  s[5]  = t[9];  s[6]  = t[14]; s[7]  = t[3];
            s[8]  = t[8];  s[9]  = t[13]; s[10] = t[2];  s[11] = t[7];
            s[12] = t[12]; s[13] = t[1];  s[14] = t[6];  s[15] = t[11];
            if (r < 14) {
                for (int c = 0; c < 4; ++c) {
                    const int o = c * 4;
                    const uint8_t a0 = s[o], a1 = s[o + 1], a2 = s[o + 2], a3 = s[o + 3];
                    const uint8_t xr = a0 ^ a1 ^ a2 ^ a3;
                    s[o]     ^= xr ^ xtime(a0 ^ a1);
                    s[o + 1] ^= xr ^ xtime(a1 ^ a2);
                    s[o + 2] ^= xr ^ xtime(a2 ^ a3);
                    s[o + 3] ^= xr ^ xtime(a3 ^ a0);
                }
            }
            const uint8_t* k = rk + r * 16;
            for (int i = 0; i < 16; ++i) s[i] ^= k[i];
        }
        std::memcpy(out, s, 16);
    }
};

// NIST SP 800-38D GF(2^128) Multiplikation fuer GHASH
void ghashMul(uint8_t x[16], const uint8_t h[16]) {
    uint64_t z0 = 0, z1 = 0;
    uint64_t v0 = loadBe64(h), v1 = loadBe64(h + 8);
    for (int i = 0; i < 16; ++i) {
        const uint8_t xi = x[i];
        for (int bit = 7; bit >= 0; --bit) {
            const uint64_t mask = -static_cast<uint64_t>((xi >> bit) & 1u);
            z0 ^= v0 & mask;
            z1 ^= v1 & mask;
            const uint64_t lsb = v1 & 1u;
            v1 = (v1 >> 1) | (v0 << 63);
            v0 = (v0 >> 1) ^ (0xe100000000000000ULL & -lsb);
        }
    }
    storeBe64(x, z0);
    storeBe64(x + 8, z1);
}

void ghashCompute(const uint8_t h[16], const uint8_t* cipher, size_t cipherLen, uint8_t out[16]) {
    uint8_t y[16]{};
    size_t pos = 0;
    while (pos + 16 <= cipherLen) {
        for (int i = 0; i < 16; ++i) y[i] ^= cipher[pos + i];
        ghashMul(y, h);
        pos += 16;
    }
    if (pos < cipherLen) {
        for (size_t i = 0; i < cipherLen - pos; ++i) y[i] ^= cipher[pos + i];
        ghashMul(y, h);
    }
    uint8_t lenBlk[16]{};
    storeBe64(lenBlk + 8, static_cast<uint64_t>(cipherLen) * 8u);
    for (int i = 0; i < 16; ++i) y[i] ^= lenBlk[i];
    ghashMul(y, h);
    std::memcpy(out, y, 16);
}

void aesCtrXor(const Aes256Ctx& aes, const uint8_t iv[12], uint32_t startCounter,
               const uint8_t* in, size_t len, uint8_t* out) {
    uint8_t cb[16], ks[16];
    std::memcpy(cb, iv, 12);
    uint32_t ctr = startCounter;
    size_t pos = 0;
    while (pos < len) {
        storeBe32(cb + 12, ctr++);
        aes.encryptBlock(cb, ks);
        const size_t take = (len - pos < 16) ? (len - pos) : 16;
        for (size_t i = 0; i < take; ++i) out[pos + i] = in[pos + i] ^ ks[i];
        pos += take;
    }
}

} // namespace

bool randomBytes(uint8_t* out, size_t len) {
    if (!out && len > 0) return false;
    const int fd = ::open("/dev/urandom", O_RDONLY | O_CLOEXEC);
    if (fd < 0) return false;
    size_t done = 0;
    while (done < len) {
        const ssize_t r = ::read(fd, out + done, len - done);
        if (r <= 0) { ::close(fd); return false; }
        done += static_cast<size_t>(r);
    }
    ::close(fd);
    return true;
}

void sha256(const uint8_t* data, size_t len, uint8_t out[32]) {
    Sha256Ctx ctx;
    ctx.init();
    ctx.update(data, len);
    ctx.finish(out);
}

void hmacSha256(const uint8_t* key, size_t keyLen, const uint8_t* msg, size_t msgLen, uint8_t out[32]) {
    uint8_t k0[64]{};
    if (keyLen > 64) {
        sha256(key, keyLen, k0);
    } else if (keyLen > 0) {
        std::memcpy(k0, key, keyLen);
    }
    uint8_t ipad[64], opad[64];
    for (int i = 0; i < 64; ++i) {
        ipad[i] = k0[i] ^ 0x36u;
        opad[i] = k0[i] ^ 0x5cu;
    }
    uint8_t inner[32];
    Sha256Ctx c1;
    c1.init();
    c1.update(ipad, 64);
    c1.update(msg, msgLen);
    c1.finish(inner);

    Sha256Ctx c2;
    c2.init();
    c2.update(opad, 64);
    c2.update(inner, 32);
    c2.finish(out);
}

void pbkdf2HmacSha256(const uint8_t* pass,
                      size_t passLen,
                      const uint8_t* salt,
                      size_t saltLen,
                      uint32_t iterations,
                      uint8_t* dkOut,
                      size_t dkLen) {
    uint8_t k0[64]{};
    if (passLen > 64) sha256(pass, passLen, k0);
    else if (passLen > 0) std::memcpy(k0, pass, passLen);

    uint8_t ipad[64], opad[64];
    for (int i = 0; i < 64; ++i) {
        ipad[i] = k0[i] ^ 0x36u;
        opad[i] = k0[i] ^ 0x5cu;
    }
    Sha256Ctx baseIn, baseOut;
    baseIn.init();  baseIn.update(ipad, 64);
    baseOut.init(); baseOut.update(opad, 64);

    uint32_t blockIdx = 1;
    size_t pos = 0;
    while (pos < dkLen) {
        uint8_t beIdx[4];
        storeBe32(beIdx, blockIdx++);

        uint8_t u[32], t[32], mid[32];
        Sha256Ctx ci = baseIn;
        ci.update(salt, saltLen);
        ci.update(beIdx, 4);
        ci.finish(mid);
        Sha256Ctx co = baseOut;
        co.update(mid, 32);
        co.finish(u);
        std::memcpy(t, u, 32);

        for (uint32_t it = 1; it < iterations; ++it) {
            ci = baseIn;
            ci.update(u, 32);
            ci.finish(mid);
            co = baseOut;
            co.update(mid, 32);
            co.finish(u);
            for (int j = 0; j < 32; ++j) t[j] ^= u[j];
        }
        const size_t take = (dkLen - pos < 32) ? (dkLen - pos) : 32;
        std::memcpy(dkOut + pos, t, take);
        pos += take;
    }
}

bool aes256GcmEncrypt(const uint8_t key[32],
                      const uint8_t iv[12],
                      const uint8_t* plain,
                      size_t plainLen,
                      uint8_t* cipherOut,
                      uint8_t tagOut[16]) {
    Aes256Ctx aes;
    aes.init(key);
    uint8_t zero[16]{}, h[16]{}, j0[16]{}, s0[16]{}, gh[16]{};
    aes.encryptBlock(zero, h);
    std::memcpy(j0, iv, 12);
    storeBe32(j0 + 12, 1u);
    aes.encryptBlock(j0, s0);

    if (plainLen > 0) {
        aesCtrXor(aes, iv, 2u, plain, plainLen, cipherOut);
    }
    ghashCompute(h, cipherOut, plainLen, gh);
    for (int i = 0; i < 16; ++i) tagOut[i] = gh[i] ^ s0[i];
    return true;
}

bool aes256GcmDecrypt(const uint8_t key[32],
                      const uint8_t iv[12],
                      const uint8_t* cipher,
                      size_t cipherLen,
                      const uint8_t tag[16],
                      uint8_t* plainOut) {
    Aes256Ctx aes;
    aes.init(key);
    uint8_t zero[16]{}, h[16]{}, j0[16]{}, s0[16]{}, gh[16]{};
    aes.encryptBlock(zero, h);
    std::memcpy(j0, iv, 12);
    storeBe32(j0 + 12, 1u);
    aes.encryptBlock(j0, s0);

    ghashCompute(h, cipher, cipherLen, gh);
    uint8_t diff = 0;
    for (int i = 0; i < 16; ++i) {
        diff |= static_cast<uint8_t>((gh[i] ^ s0[i]) ^ tag[i]);
    }
    if (diff != 0) return false;

    if (cipherLen > 0) {
        aesCtrXor(aes, iv, 2u, cipher, cipherLen, plainOut);
    }
    return true;
}

} // namespace mx::core::portable
