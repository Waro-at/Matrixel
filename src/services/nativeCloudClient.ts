// Matrixel Native Cloud Client — Schlanke OOP-Fassade (Module unter src/services/nativeCloud/)
export type {
  OpenAiToolCall,
  NativeStreamCallbacks,
  NativeWebSourceRef,
  NativePayloadAttachment,
  NativeChatMessageInput,
  NativeArchivedMessageInput,
} from './nativeCloud/nativeCloudTypes';

export {
  testNativeCloudApiKey,
  fetchNativeGeminiModels,
  fetchNativeCloudProviderModels,
} from './nativeCloud/NativeCloudCatalogService';

export { runNativeGeminiWebResearch } from './nativeCloud/NativeGeminiWebResearcher';
export { streamNativeExternalCloudChat } from './nativeCloud/NativeExternalCloudStreamer';
export { streamNativeGeminiChat } from './nativeCloud/NativeGeminiStreamer';

export {
  nativeRouteThinking,
  nativeCompressMemoryChunk,
  nativeTranscribeAudio,
  nativeGenerateGeminiTts,
} from './nativeCloud/NativeCloudUtilities';
