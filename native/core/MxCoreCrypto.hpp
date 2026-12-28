#pragma once

#include <cstdint>
#include <string>
#include <string_view>
#include <utility>
#include <vector>

namespace mx::core {

struct X25519KeyPair {
    std::string publicKeyB64;
    std::string privateKeyB64;
};

class MxCoreCrypto {
public:
    static constexpr const char* kE2eePrefix = "e2ee:v1:";
    static constexpr const char* kWrapPrefix = "mxwrap:v1:";

    static bool isEncryptedText(std::string_view raw);
    static std::string encryptText(std::string_view plainText, std::string_view passphrase);
    static std::string decryptText(std::string_view cipherText, std::string_view passphrase, bool* okOut = nullptr);
    static std::string decryptWithCandidates(std::string_view cipherText,
                                             const std::vector<std::string>& candidates,
                                             bool* okOut = nullptr);

    static std::string computeKeyCheckId(std::string_view passphrase);
    static std::string createSealCanary(std::string_view userId, std::string_view keyId, std::string_view passphrase);
    static bool verifySealCanary(std::string_view canaryCipher, std::string_view passphrase);

    // X25519 Keypair & Raum-Schluessel-Wrapping fuer 1-Klick User-Einladungen
    static X25519KeyPair generateX25519KeyPair();
    static std::string wrapSecretForRecipient(std::string_view secretPlain, std::string_view recipientPubKeyB64);
    static std::string unwrapSecretWithPrivateKey(std::string_view wrappedToken,
                                                  std::string_view recipientPrivKeyB64,
                                                  bool* okOut = nullptr);

    static std::string sha256Hex(std::string_view data, bool upperCase = false);
    static std::string base64Encode(const uint8_t* data, size_t len);
    static std::vector<uint8_t> base64Decode(std::string_view b64);
    static std::string randomUuidV4();
    static int64_t nowMs();
    static std::string trim(std::string_view sv);
};

} // namespace mx::core
