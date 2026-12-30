#pragma once

#include <cstdint>

namespace mx::core::portable {

void x25519ScalarMult(const uint8_t scalar[32], const uint8_t point[32], uint8_t out[32]);
void x25519PublicFromPrivate(const uint8_t priv[32], uint8_t pubOut[32]);

} // namespace mx::core::portable
