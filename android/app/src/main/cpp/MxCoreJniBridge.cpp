#include <jni.h>
#include "MxCoreMobileVault.hpp"
#include "MxCoreJson.hpp"

#include <mutex>
#include <string>

namespace {

mx::core::MxCoreMobileVault& vaultSingleton() {
    static mx::core::MxCoreMobileVault instance;
    return instance;
}

std::string jstrToStd(JNIEnv* env, jstring s) {
    if (!s) return {};
    const char* chars = env->GetStringUTFChars(s, nullptr);
    if (!chars) return {};
    std::string out(chars);
    env->ReleaseStringUTFChars(s, chars);
    return out;
}

jstring stdToJstr(JNIEnv* env, const std::string& s) {
    return env->NewStringUTF(s.c_str());
}

} // namespace

extern "C" {

JNIEXPORT jstring JNICALL
Java_com_matrixel_app_MatrixelCorePlugin_nativeOpenVault(
    JNIEnv* env, jclass, jstring dbPath, jstring userId, jstring displayName, jstring keyPairFilePath) {
    std::string err;
    const std::string db = jstrToStd(env, dbPath);
    const std::string uid = jstrToStd(env, userId);
    const std::string dn = jstrToStd(env, displayName);
    const std::string kp = jstrToStd(env, keyPairFilePath);

    if (!vaultSingleton().open(db, uid, dn, &err)) {
        mx::core::MxJsonValue o = mx::core::MxJsonValue::makeObject();
        o.set("ok", false);
        o.set("error", err);
        return stdToJstr(env, o.dump());
    }
    return stdToJstr(env, vaultSingleton().ensureUserContextJson(uid, dn, kp));
}

JNIEXPORT jstring JNICALL
Java_com_matrixel_app_MatrixelCorePlugin_nativeGetStatusJson(
    JNIEnv* env, jclass, jstring userId, jstring passphrase) {
    return stdToJstr(env, vaultSingleton().getStatusJson(jstrToStd(env, userId), jstrToStd(env, passphrase)));
}

JNIEXPORT jstring JNICALL
Java_com_matrixel_app_MatrixelCorePlugin_nativeReadCatalogJson(
    JNIEnv* env, jclass, jstring userId) {
    return stdToJstr(env, vaultSingleton().readCatalogJson(jstrToStd(env, userId)));
}

JNIEXPORT jstring JNICALL
Java_com_matrixel_app_MatrixelCorePlugin_nativeReadSingleChatJson(
    JNIEnv* env, jclass, jstring chatId, jlong tailBlocks) {
    return stdToJstr(env, vaultSingleton().readSingleChatJson(jstrToStd(env, chatId), static_cast<int64_t>(tailBlocks)));
}

JNIEXPORT jstring JNICALL
Java_com_matrixel_app_MatrixelCorePlugin_nativeSearchChatsJson(
    JNIEnv* env, jclass, jstring query) {
    return stdToJstr(env, vaultSingleton().searchChatsJson(jstrToStd(env, query)));
}

JNIEXPORT jstring JNICALL
Java_com_matrixel_app_MatrixelCorePlugin_nativeReadBoardJson(
    JNIEnv* env, jclass, jstring userId) {
    return stdToJstr(env, vaultSingleton().readBoardJson(jstrToStd(env, userId)));
}

JNIEXPORT jstring JNICALL
Java_com_matrixel_app_MatrixelCorePlugin_nativeUpsertConversationsJson(
    JNIEnv* env, jclass, jstring payloadJson, jstring defaultUserId) {
    return stdToJstr(env, vaultSingleton().upsertConversationsJson(
        jstrToStd(env, payloadJson), jstrToStd(env, defaultUserId)));
}

JNIEXPORT jstring JNICALL
Java_com_matrixel_app_MatrixelCorePlugin_nativeUpsertBoardJson(
    JNIEnv* env, jclass, jstring boardJson, jstring ownerUserId) {
    return stdToJstr(env, vaultSingleton().upsertBoardJson(
        jstrToStd(env, boardJson), jstrToStd(env, ownerUserId)));
}

JNIEXPORT jstring JNICALL
Java_com_matrixel_app_MatrixelCorePlugin_nativeBuildPushBatchJson(
    JNIEnv* env, jclass, jstring userId, jstring passphrase, jlong limit) {
    return stdToJstr(env, vaultSingleton().buildPushBatchJson(
        jstrToStd(env, userId), jstrToStd(env, passphrase), static_cast<int64_t>(limit)));
}

JNIEXPORT jstring JNICALL
Java_com_matrixel_app_MatrixelCorePlugin_nativeAckPushBatchJson(
    JNIEnv* env, jclass, jstring userId, jlong maxOutboxSeq) {
    return stdToJstr(env, vaultSingleton().ackPushBatchJson(
        jstrToStd(env, userId), static_cast<int64_t>(maxOutboxSeq)));
}

JNIEXPORT jstring JNICALL
Java_com_matrixel_app_MatrixelCorePlugin_nativeCurrentPullWindowJson(
    JNIEnv* env, jclass, jstring userId) {
    return stdToJstr(env, vaultSingleton().currentPullWindowJson(jstrToStd(env, userId)));
}

JNIEXPORT jstring JNICALL
Java_com_matrixel_app_MatrixelCorePlugin_nativeApplyPullPageJson(
    JNIEnv* env, jclass, jstring userId, jstring pageResponseJson, jstring keysJsonArray) {
    return stdToJstr(env, vaultSingleton().applyPullPageJson(
        jstrToStd(env, userId), jstrToStd(env, pageResponseJson), jstrToStd(env, keysJsonArray)));
}

} // extern "C"
