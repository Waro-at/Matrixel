#pragma once

#include <cstddef>
#include <cstdint>

namespace mx::core::portable {

bool randomBytes(uint8_t* out, size_t len);
void sha256(const uint8_t* data, size_t len, uint8_t out[32]);
void hmacSha256(const uint8_t* key, size_t keyLen, const uint8_t* msg, size_t msgLen, uint8_t out[32]);
void pbkdf2HmacSha256(const uint8_t* pass,
                      size_t passLen,
                      const uint8_t* salt,
                      size_t saltLen,
                      uint32_t iterations,
                      uint8_t* dkOut,
                      size_t dkLen);

bool aes256GcmEncrypt(const uint8_t key[32],
                      const uint8_t iv[12],
                      const uint8_t* plain,
                      size_t plainLen,
                      uint8_t* cipherOut,
                      uint8_t tagOut[16]);

bool aes256GcmDecrypt(const uint8_t key[32],
                      const uint8_t iv[12],
                      const uint8_t* cipher,
                      size_t cipherLen,
                      const uint8_t tag[16],
                      uint8_t* plainOut);

} // namespace mx::core::portable
