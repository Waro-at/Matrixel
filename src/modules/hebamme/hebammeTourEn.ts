import type { LanguageCode } from '../../i18n/translations';

export interface LocalizedHebammeStepCopy {
  title: string;
  spoken: string;
  tip: string;
}

/**
 * Vollständige englische Master-Übersetzung aller 127 interaktiven Hilfe-Stationen
 * (Anzeigetext für Englisch + Audio-Quelle für Englisch und internationalen Sprach-Fallback).
 */
export const HEBAMME_STEPS_EN: Record<string, LocalizedHebammeStepCopy> = {
  "main-overview": {
    "title": "Welcome to your Matrixel workspace!",
    "spoken": "Here you can see your entire Matrixel workspace: your conversation library on the left, the model and tool bar at the top, and your control center for writing, speaking, and researching at the bottom.",
    "tip": "In Field Info mode via the question mark at the top right, you can also click any icon directly!"
  },
  "main-sb-collapse": {
    "title": "Collapse & expand sidebar",
    "spoken": "Use this toggle to fold away the left sidebar completely whenever your chat or workbench needs maximum screen width.",
    "tip": "Click the same icon at the top left anytime to bring it right back."
  },
  "main-sb-search": {
    "title": "Real-time full-text search",
    "spoken": "Search across all your conversations, message contents, and file names simultaneously in real time — including archived chats.",
    "tip": "Press Escape to clear the search box instantly."
  },
  "main-sb-settings": {
    "title": "Open Settings",
    "spoken": "Just like the gear icon at the top right, this button at the bottom conveniently opens Matrixel Settings for models, behavior, data privacy, and conferences.",
    "tip": "Both buttons open the exact same Settings menu."
  },
  "main-msg-scrolltop": {
    "title": "Jump to the top of the message",
    "spoken": "On long AI replies, this upward arrow smoothly takes you straight to the beginning of the current answer or further up in the conversation.",
    "tip": "Saves long manual scrolling on detailed explanations."
  },
  "main-msg-scrollbottom": {
    "title": "Jump to the end of the chat",
    "spoken": "Whenever you are reading older messages further up, one click on this downward arrow jumps right back to the latest answer at the bottom.",
    "tip": "Appears automatically as soon as you scroll up a bit."
  },
  "main-sb-newchat": {
    "title": "New Chat & full-text search",
    "spoken": "At the top left you can start a fresh conversation anytime or search all chats, messages, and file names in real time right below.",
    "tip": "Matches from your archive are automatically included in search results."
  },
  "main-sb-folders": {
    "title": "Pinned chats & topic folders",
    "spoken": "Pin important chats to the top or organize them into custom topic folders. Right-clicking a chat opens all options to rename, move, or archive it.",
    "tip": "On touchscreens, the three-dot menu next to a chat opens the exact same options."
  },
  "main-sb-wbbadge": {
    "title": "Wrench + number on chat (Workbench project)",
    "spoken": "Whenever you see this small wrench with a number next to a chat title, that conversation is linked to a software project in your workbench. The number shows how many code blocks the project holds — and clicking the wrench opens both the chat and the workbench right away!",
    "tip": "You can also unlink a project from a chat anytime via the three-dot menu."
  },
  "main-sb-archive": {
    "title": "Smart chat archive",
    "spoken": "Simply move finished projects into the archive: your sidebar stays neat and tidy, while not a single thought is ever lost.",
    "tip": "Archived chats can be restored to your active list anytime with one click."
  },
  "main-sb-sync": {
    "title": "Device synchronization (Cloud Sync)",
    "spoken": "This status card shows live whether your devices are in sync. Click the circular arrow to trigger an immediate sync or click the card to open sync settings.",
    "tip": "When your End-to-End Vault is active, you will also see the green E2EE shield here."
  },
  "main-sb-status": {
    "title": "Quick status for active model & sync",
    "spoken": "At the bottom of the sidebar you can see at a glance whether device sync is connected and which AI model is currently active.",
    "tip": "Clicking it takes you straight to the matching Settings tab."
  },
  "main-hdr-model": {
    "title": "Quick model switcher at top left",
    "spoken": "Use this selector right in the middle of an ongoing conversation to switch in a flash between cloud models and your own local home graphics card.",
    "tip": "The 3-tier memory seamlessly carries the conversation thread over to the new model."
  },
  "main-hdr-star": {
    "title": "Save as default AI",
    "spoken": "Click the star to save the currently selected AI model as your personal favorite so every new chat starts automatically with this AI.",
    "tip": "When the star glows gold, this model is already your active default."
  },
  "main-hdr-pause": {
    "title": "AI Quiet Mode (Pause switch)",
    "spoken": "Clicking this pause sign mutes all AI replies — ideal for writing personal notes, drafts, or chatting undisturbed human-to-human in a conference room.",
    "tip": "Click a second time to wake your previously active model right back up."
  },
  "main-hdr-wol": {
    "title": "Wake Home PC with one click",
    "spoken": "Use this wake button to boot up your sleeping home PC and graphics card comfortably from the couch or while on the go.",
    "tip": "Appears automatically once Wake-on-LAN is enabled in Model Settings."
  },
  "main-hdr-conf": {
    "title": "Open conference room",
    "spoken": "Click this people icon to open the conference room and invite friends, family, or colleagues — along with their own AIs — encrypted peer-to-peer around one shared table.",
    "tip": "Your other private chats and your archive remain completely invisible to guests."
  },
  "main-hdr-wb": {
    "title": "Toggle Two-Chamber Workbench",
    "spoken": "This wrench opens your dedicated coding and project workbench on the right, where a second specialized AI builds and verifies real source code.",
    "tip": "Under Settings -> App & Data, you can show or hide the Workbench module anytime."
  },
  "main-hdr-memory": {
    "title": "Memory Inspector (All 3 tiers)",
    "spoken": "Behind the brain icon lies the heart of Matrixel: inspect and curate your relationship profile, all compressed memory blocks, and your global knowledge transparently.",
    "tip": "The small number next to the brain shows how many memory blocks this chat has stored."
  },
  "main-hdr-export": {
    "title": "Export conversation as Markdown",
    "spoken": "Click this download arrow to save the entire current conversation cleanly formatted as a readable Markdown text file.",
    "tip": "Perfect for archiving project results or documentation."
  },
  "main-hdr-palette": {
    "title": "Color world & design mode (Light / Dark / System)",
    "spoken": "Via the color palette at the top right, switch live between System, Light, and Dark mode plus five harmonious accent palettes — seeing the effect immediately on your open chat.",
    "tip": "On smartphone OLED displays, Dark mode also saves noticeable battery power."
  },
  "main-hdr-settings": {
    "title": "Open all Settings",
    "spoken": "The gear opens your control center for AI providers, local graphics card, behavior, End-to-End Vault, backups, and the conference room.",
    "tip": "Inside Settings, the question mark at the top right is always ready to guide you too."
  },
  "main-hdr-profile": {
    "title": "My Profile & Avatar",
    "spoken": "Click your round profile picture to customize your display name and avatar.",
    "tip": "Pick one of the built-in Cosmos avatars or upload your own photo from your device."
  },
  "main-cmp-box": {
    "title": "Your input box (Text & drag-and-drop)",
    "spoken": "Type your messages here or simply drag images, PDFs, and code files straight into the box with your mouse.",
    "tip": "Press Shift + Enter to insert a line break without sending."
  },
  "main-cmp-warners": {
    "title": "Cost warning badges on top edge (Preview)",
    "spoken": "Look at the top edge: these small warning badges appear automatically whenever Archive, Web Search, Workbench, or high Thinking Depth stay switched on — forgetting them in long chats can get pricey! One click turns them right off.",
    "tip": "This preview hides itself again right after this explanation step."
  },
  "main-cmp-pearls": {
    "title": "10-Bead Bar (Thermal Prompt Cache)",
    "spoken": "On the right edge, ten small beads show live how long your fast prompt cache stays warm. While glowing, you save up to ninety-five percent on token costs!",
    "tip": "Click the beads to jump straight to the cache settings in the Memory Inspector."
  },
  "main-cmp-attach": {
    "title": "Paperclip · Attach photos, PDFs & files",
    "spoken": "Attach photos, large PDF documents, or source code. For photos, choose right on the thumbnail between lightning-fast Compact mode and lossless Original.",
    "tip": "Pasting screenshots directly from your clipboard with Ctrl + V works out of the box."
  },
  "main-cmp-imgmode": {
    "title": "Image generation mode",
    "spoken": "When this picture icon is active, the AI paints a brand-new image from your next description or edits an attached photo to your wishes.",
    "tip": "Simply toggle the icon off afterwards for regular text questions."
  },
  "main-cmp-mic": {
    "title": "Voice dictation via microphone",
    "spoken": "One click on the microphone lets you speak freely. As soon as you pause briefly, recording stops automatically and places the finished text into the input box.",
    "tip": "Ideal for longer thoughts or effortless hands-free dictation."
  },
  "main-cmp-speak": {
    "title": "Read replies aloud automatically",
    "spoken": "Use this speaker button to turn voice output on or mute — or stop an ongoing voice playback immediately with a single click.",
    "tip": "Works identically in Full Mode as well as in the calm Simple View."
  },
  "main-cmp-archive": {
    "title": "Archive Recall (Deep verbatim memory)",
    "spoken": "Turn on this book icon when you want the AI to look up distant original messages word for word from your local archive.",
    "tip": "Cost tip: Turn it back off afterwards — compact memory blocks are plenty for normal chats!"
  },
  "main-cmp-web": {
    "title": "Live internet & web search",
    "spoken": "Via the globe icon, the AI fetches fresh facts and news live from the web — choosing between fast, thorough, or deep research.",
    "tip": "Turning web search off again afterwards saves both time and tokens."
  },
  "main-cmp-thinking": {
    "title": "Thinking depth (Reasoning control)",
    "spoken": "Control how deeply the model thinks before replying. In the recommended Auto-Save mode, a lightweight guard checks first whether deep reasoning is even needed.",
    "tip": "Reliably prevents expensive reasoning tokens on simple everyday questions."
  },
  "main-cmp-wb": {
    "title": "Include Workbench knowledge in main chat",
    "spoken": "Normally a firewall keeps long source code out of your main chat. Turn on this wrench when you want the main chat to read your technical workbench index too.",
    "tip": "Appears automatically whenever a workbench project is linked."
  },
  "main-cmp-wbsend": {
    "title": "Send task straight to Workbench (Preview)",
    "spoken": "Use this wrench-arrow button to send your text not into the normal chat, but straight into the right-hand Workbench as a concrete coding or build task!",
    "tip": "Plan on the left in chat, then build cleanly on the right with this arrow."
  },
  "main-cmp-vision": {
    "title": "Easel · Image Analysis Specialist (Preview)",
    "spoken": "As soon as you attach a photo and have chosen a Vision AI in Settings, this little artist at the easel appears: one click sends the photo straight to your image analysis specialist without changing your main model!",
    "tip": "Awesome for analyzing photos or screenshots while using a pure text or coding model."
  },
  "main-cmp-send": {
    "title": "Send message or stop active reply",
    "spoken": "The round arrow on the far right sends your message — and transforms into a stop button during generation in case you want to cancel immediately.",
    "tip": "Simply press Enter for quick sending."
  },
  "wbp-overview": {
    "title": "Welcome to your Two-Chamber Workbench!",
    "spoken": "This is your personal software and project forge! While you discuss ideas calmly in the main chat on the left, a second specialized AI works right here on real program code — cleanly separated by a firewall.",
    "tip": "Via the question mark at the top right, choose Field Info to click any workbench button individually."
  },
  "wbp-project": {
    "title": "Active project & Project Cabinet",
    "spoken": "At the top left you see which project is currently docked to this chat. Click the project name anytime to open the Project Cabinet to switch or create projects.",
    "tip": "Multiple chats can even collaborate on the same software project if desired."
  },
  "workbench:main-sb-wbbadge": {
    "title": "Wrench + number on the left chat list",
    "spoken": "Glance over to your chat list on the left: once a chat is linked to a workbench project, it wears this small wrench with its block count. Clicking it later reopens that exact chat together with your workbench!",
    "tip": "You can also detach the project link via the three-dot menu on the chat."
  },
  "wbp-options": {
    "title": "Workbench options, write lock & safety ZIP",
    "spoken": "Behind this sliders icon you configure thinking depth, step time limits, automatic write-back of modified files, and automatic safety backups.",
    "tip": "When write protection is on, the workbench dry-tests changes without touching files on disk."
  },
  "wbp-opt-chatmodel": {
    "title": "Workbench setting · Coding Worker AI",
    "spoken": "Inside the opened options menu, first pick the Worker AI for code: either follow your active chat model automatically or assign a dedicated coding specialist permanently.",
    "tip": "This options menu closes itself automatically right after these five explanations."
  },
  "wbp-opt-maintmodel": {
    "title": "Workbench setting · Curator & Index AI",
    "spoken": "Right below, pick the maintenance model: after each run it summarizes modified source files concisely so your workbench keeps instant oversight even on huge projects.",
    "tip": "A fast, inexpensive model saves real money quietly in the background."
  },
  "wbp-opt-depth": {
    "title": "Workbench setting · Reply detail & thinking depth",
    "spoken": "On the left, choose how thoroughly the workbench explains its steps; on the right, set thinking depth from Minimal for quick edits up to Maximum for tricky software architecture.",
    "tip": "For everyday tasks, Thorough (Medium) usually hits the sweet spot of speed and precision."
  },
  "wbp-opt-limits": {
    "title": "Workbench setting · Max code length & timeout",
    "spoken": "Define how long generated code may be per step and set a safety timeout per stage via the slider so no build task can ever hang endlessly.",
    "tip": "By default, 32,768 output tokens handle even large source files comfortably."
  },
  "wbp-opt-safety": {
    "title": "Workbench setting · Write lock, source sync & Vault ZIP",
    "spoken": "At the bottom sits your safety net: control whether changes write directly to disk, re-scan project files fresh from your drive anytime, and automatically create a safety ZIP in your vault before edits.",
    "tip": "With automatic safety ZIP enabled, you can experiment boldly — every state stays backed up!"
  },
  "wbp-forge": {
    "title": "Package Forge (ZIP, Linux, Android & Windows)",
    "spoken": "The package icon opens your delivery forge: turn your finished project into a clean milestone ZIP or ready-to-install apps at the push of a button.",
    "tip": "Built packages appear right underneath with their own download button."
  },
  "wbp-cloud": {
    "title": "Workbench cloud sync",
    "spoken": "Use this cloud button to sync your current project index and all workbench blocks encrypted across your other personal devices.",
    "tip": "Start a project on your desktop PC and continue seamlessly on your laptop."
  },
  "wbp-db": {
    "title": "Workbench database & version archive",
    "spoken": "The database icon opens the Workbench Memory tab: inspect every indexed source file, the compact project memory, and all restorable file versions.",
    "tip": "If anything ever goes wrong, restore any earlier file version there with one click."
  },
  "wbp-detail": {
    "title": "View mode (Compact vs. Detailed)",
    "spoken": "Toggle whether work cards stay calmly summarized or display every single technical build step in full.",
    "tip": "Even in Compact view, you can expand any individual card whenever needed."
  },
  "wbp-model": {
    "title": "Select dedicated Workbench AI",
    "spoken": "Here shines a huge advantage of the two-chamber design: assign a specialized coding model to your Workbench while running a fast everyday model in your main chat on the left!",
    "tip": "Choose freely between cloud coders and local models on your home GPU."
  },
  "wbp-workspace": {
    "title": "Project Cabinet & live work cards with build check",
    "spoken": "In this main area you first dock a project. Afterwards, every build order creates a live work card showing modified files, elapsed time, and the automated build verification result.",
    "tip": "If the build check spots an error, send a quick follow-up task to fix it right away."
  },
  "wbp-composer": {
    "title": "Direct Workbench task input",
    "spoken": "At the bottom you give concrete build or repair instructions straight to the workbench. While running, the Send button turns into a red instant-stop switch.",
    "tip": "Alternatively, draft tasks in the main chat on the left and send them over with the wrench-arrow."
  },
  "cbar-overview": {
    "title": "Your live Conference Bar above the chat",
    "spoken": "As long as you are connected to a conference room, this bar accompanies you at the top: see all participants, control your AI privacy with one click, and direct table rules as host.",
    "tip": "If you switch to another private chat meanwhile, the bar shrinks into a gentle status pill."
  },
  "cbar-status": {
    "title": "Room status, file progress & Host house rules",
    "spoken": "On the left you see connection status, room code, and everyone at the table. As the crowned host, click any participant name to mute their AI or remove them from the room. Live badges also show file transfers.",
    "tip": "Click the room name on the far left to quickly open Conference Settings."
  },
  "cbar-vis": {
    "title": "Live switch: In Room · On @Mention · Just for Me",
    "spoken": "Switch your AI mode mid-conversation with one click: In Room replies openly at the table. On @Mention listens quietly and only speaks when someone types @ plus its name — like @Luna. And in purple Just for Me mode, both your question and AI reply stay 100% private on your device!",
    "tip": "Pro tip: Keep it on @Mention to chat peacefully with people and call your AI via @Name whenever needed!"
  },
  "cbar-director": {
    "title": "Table Director (Host Only · All AIs · AI Pause)",
    "spoken": "Here the host sets table order: allow only the host AI to answer, all public AIs together — or pause all public AIs so humans can talk undisturbed.",
    "tip": "Your personal purple Just for Me whisper AI continues working privately even during a public AI pause!"
  },
  "cbar-sync": {
    "title": "Re-sync room chat history",
    "spoken": "If a guest joins later or had a brief connection drop, this sync button broadcasts the current conversation state freshly to all connected devices.",
    "tip": "Ensures with one click that everyone at the table sees the exact same history."
  },
  "cbar-settings": {
    "title": "Open Conference Settings",
    "spoken": "Jump straight to the Conference tab to share your room code or customize your AI call name and persona role.",
    "tip": "Your active P2P connection stays smoothly running while you check settings."
  },
  "cbar-disconnect": {
    "title": "Disconnect cleanly from conference room",
    "spoken": "Click Disconnect to leave the live conference connection. The conversation itself stays safely saved in your own sidebar afterwards.",
    "tip": "You can reconnect anytime later using the same room code."
  },
  "mem-conv-overview": {
    "title": "Overview · Conversation Memory",
    "spoken": "Welcome to Conversation Memory! While ordinary chats grow forgetful, sluggish, or expensive over time, Matrixel works in clean memory tiers and saves up to ninety-seven percent in compute costs.",
    "tip": "Overview: Let us walk through each control from top to bottom."
  },
  "mem-master": {
    "title": "Two-Tier Memory on / off",
    "spoken": "Use this master switch to turn automatic long-term compression on or off for this specific chat. Your visible chat history always stays 100% intact in full original text.",
    "tip": "Rule of thumb: Keep enabled in daily use — only pause briefly for verbatim proofreading."
  },
  "mem-window": {
    "title": "Focus window & batch size",
    "spoken": "These two numbers control short-term focus: on the left, how many latest messages stay verbatim in focus; on the right, how many older turns get bundled into each memory block.",
    "tip": "When Model Auto-Sizing below is active, Matrixel picks ideal values for your model automatically."
  },
  "mem-cache": {
    "title": "Prompt Cache & 10-Bead Indicator",
    "spoken": "While the ten beads on your input box glow warm, cloud models save up to ninety-five percent in token costs. That is why Matrixel waits for a natural pause before folding older blocks.",
    "tip": "Rule of thumb: Keep Wait for cold cache enabled. Only switch to Immediate on tight local GPUs."
  },
  "mem-media": {
    "title": "Image retention diet in short-term memory",
    "spoken": "Sending photos repeatedly costs huge token amounts. In Auto mode, the AI keeps new images in view for follow-up questions and gently phases older photos out of API payloads afterwards.",
    "tip": "Good to know: Inside your chat window itself, all your images remain permanently visible."
  },
  "mem-docs": {
    "title": "Document & PDF retention slider",
    "spoken": "Likewise, this slider protects against heavy PDF and text attachments. Thanks to cache-friendly step automation, you can ask several follow-up questions without breaking your cache discount.",
    "tip": "Phased-out documents remain clickable and downloadable in your chat at any time."
  },
  "mem-stats": {
    "title": "Efficiency balance & background model",
    "spoken": "The live balance shows your conversation size in book pages and your percentage savings per question. Below, pick an economical helper model or trigger compression manually.",
    "tip": "Tip: A fast Flash or local model handles background compression for fractions of a cent."
  },
  "mem-style": {
    "title": "Relationship & Style Profile",
    "spoken": "In this profile box I remember lasting key facts, your preferred tone, and firm project decisions. You can edit the text yourself anytime and save directly.",
    "tip": "Practical tip: If a key project plan changes, update it right here so old assumptions vanish immediately."
  },
  "mem-blocks": {
    "title": "Compressed blocks · What actually gets sent",
    "spoken": "Here lies the secret behind your savings: your long visible chat stays purely local on your device! Instead, the AI receives these compact blocks whose message numbers point to the archived history.",
    "tip": "Read or refine any block by hand, or bundle and clean up ranges via From–To."
  },
  "mem-first-block": {
    "title": "Message range & verbatim lookup via Archive: ON",
    "spoken": "Whenever you do want the AI to read word for word inside those older original messages, simply turn on Archive at the bottom input bar. It can then pull exact quotes from local history — using more tokens just for that turn.",
    "tip": "Rule of thumb: Keep 🗄️ Archive off in daily use and enable it only when hunting exact old quotes."
  },
  "mem-workbench": {
    "title": "Overview · Workbench Memory",
    "spoken": "Here in the second tab lives your isolated Workbench Memory — strictly separated from regular chat. It manages exclusively your program code, functions with line numbers, and prior file versions.",
    "tip": "Two-chamber principle: Your main chat stays light while the workbench knows every code detail here."
  },
  "wb-ingest": {
    "title": "Ingest source code & back up database",
    "spoken": "Use this toolbar to scan a project folder straight from disk or via ZIP archive. On the right, export or restore your complete workbench database anytime as a JSON backup.",
    "tip": "Handy: Before each build run, the workbench also syncs modified files from disk automatically."
  },
  "wb-sizing": {
    "title": "Code focus (5) & batch size (1)",
    "spoken": "In software code, every single file edit matters immediately. That is why batch size deliberately sits at one and live focus at five steps — keeping your symbol index line-accurate after every build.",
    "tip": "Click Default (5 / 1) anytime to return to the optimal setting for software projects."
  },
  "wb-stats": {
    "title": "Workbench balance & symbol index",
    "spoken": "The workbench balance displays all indexed files, functions, lines of code, and book-page equivalents. Instead of sending hundreds of pages of raw code, the AI consults this lean symbol index and often saves over ninety-five percent of tokens.",
    "tip": "Quick check: Right after ingesting, verify here that all files and symbols were captured cleanly."
  },
  "wb-delete": {
    "title": "Clean up workbench blocks From–To",
    "spoken": "Use this cleanup tool to remove outdated log blocks from a chosen number range if a project has grown over many weeks.",
    "tip": "Important: Your actual project source files on disk remain completely untouched."
  },
  "wb-search": {
    "title": "Instant search across files & functions",
    "spoken": "Find any file, route, or function across your project instantly via the search bar. Right below, let us expand a real workbench block to peek inside!",
    "tip": "Tip: Type a function name — Matrixel immediately filters all matching code blocks."
  },
  "wb-open-block": {
    "title": "Expanded block · Table of contents instead of raw code",
    "spoken": "I just expanded this block for you: although the complete source file sits locally in memory, it is not expensively resent every time! Only the lean function index travels along, and the AI reads targeted lines on demand.",
    "tip": "That keeps even huge programs with tens of thousands of lines fast and remarkably economical."
  },
  "wb-timemachine": {
    "title": "Code lines & Local Backup Time Machine",
    "spoken": "Inside the opened code viewer, notice the version buttons above the code lines: before every modification, the workbench automatically saves the previous state as a local backup. One click restores any earlier version instantly.",
    "tip": "Safety net: Click any amber backup version to inspect or restore earlier code."
  },
  "set-engines-overview": {
    "title": "Overview · Models & AI Providers",
    "spoken": "Welcome to the Models tab! At the top you see three main switches: Ollama on the left, LM Studio and llama.cpp in the middle, and Cloud AIs on the right. Let us walk through them cleanly from left to right.",
    "tip": "You can switch the active model anytime — even right in the middle of an ongoing chat."
  },
  "set-default-ai": {
    "title": "Global default AI for new chats",
    "spoken": "In this bar you choose which favorite model Matrixel starts with automatically whenever you click New Chat.",
    "tip": "You can also mark any model in the model lists below as your default via its star icon."
  },
  "set-engine-ollama": {
    "title": "1st Switch · Ollama (Local AI)",
    "spoken": "Let us start on the left with the first switch: Ollama Local. Clicking it opens all settings below for running your own free AI right on your home PC or server.",
    "tip": "All data stays 100% private on your own hardware — at zero ongoing cost."
  },
  "set-local-presets": {
    "title": "Quick presets for port & endpoint",
    "spoken": "One click on a quick preset fills in the matching port number for your local service — port 11434 for Ollama — automatically.",
    "tip": "No need to memorize technical API endpoint paths."
  },
  "set-local-dualip": {
    "title": "Dual-IP Auto-Failover (Home Wi-Fi + Global VPN)",
    "spoken": "Enter your fast home LAN IP at the top and your VPN address via Tailscale, NetBird, or WireGuard right below. On the go, Matrixel switches over automatically within one and a half seconds.",
    "tip": "Expand the open-source VPN cheat sheet underneath for step-by-step setup instructions."
  },
  "set-local-transport": {
    "title": "Connection mode (Server Proxy vs. Browser)",
    "spoken": "On a desktop PC, Server Proxy forwards requests reliably without browser CORS blocks, whereas smartphones and tablets connect directly over Wi-Fi or VPN.",
    "tip": "On a desktop PC at home, Server Proxy is almost always the best choice."
  },
  "set-local-models": {
    "title": "Test connection & load local models",
    "spoken": "Click Test Connection & Load Models to measure response latency and list every model installed on your graphics card for instant selection.",
    "tip": "You can also type in custom model names manually right underneath anytime."
  },
  "set-local-defaults": {
    "title": "Local model defaults (Temperature & num_ctx)",
    "spoken": "Configure temperature and especially the context window num_ctx individually per local model — tailored right to your GPU memory.",
    "tip": "Rule of thumb: 8k to 16k is gentle on smaller GPUs; 32k and above suits plenty of VRAM."
  },
  "set-local-wol": {
    "title": "Wake Home PC (Wake-on-LAN)",
    "spoken": "Enable this option to place a wake button right in the top header bar, letting you boot up your sleeping home PC from the couch or on the road.",
    "tip": "After sending the wake packet, Matrixel checks automatically until your local AI reports Awake in green."
  },
  "set-local-guide": {
    "title": "Expandable quick guide (Linux & Android)",
    "spoken": "At the very bottom you will find copy-ready commands to expose Ollama on your home network or even run it locally on Android.",
    "tip": "Every command copies to your clipboard with a single click."
  },
  "set-engine-lmstudio": {
    "title": "2nd Switch · LM Studio & llama.cpp",
    "spoken": "Now let us move to the middle switch at the top: LM Studio and llama.cpp. Underneath, it uses the exact same familiar LAN, VPN, and Wake-on-LAN setup as Ollama — adding just one extra field.",
    "tip": "Default port is 1234 for LM Studio, and usually 8080 for llama.cpp."
  },
  "set-local-token": {
    "title": "Optional Access Token for local servers",
    "spoken": "If your LM Studio, vLLM, or llama.cpp server is protected by a password, simply enter your local Bearer access token here. Every other field works just like before.",
    "tip": "If your server runs unprotected on your private home LAN, simply leave this field blank."
  },
  "set-engine-cloud": {
    "title": "3rd Switch · Cloud AI",
    "spoken": "And at the top right, the third switch selects Cloud AI: here you connect major online providers like Gemini, OpenRouter, Claude, ChatGPT, and Mistral.",
    "tip": "Ideal for deep web research, image generation, or whenever no home PC is running."
  },
  "set-cloud-apikey": {
    "title": "Cloud provider, API key & live catalog fetch",
    "spoken": "Pick your cloud provider here, store your API key securely, and fetch the latest available models live from the provider with one click.",
    "tip": "Beginner tip: A single OpenRouter key unlocks hundreds of top models at once."
  },
  "set-cloud-catalog": {
    "title": "Model catalog, categories & quick menu",
    "spoken": "Filter models by Everyday, Pro, or Image AI. Toggle In Menu to choose which models appear in your top header bar for instant switching.",
    "tip": "Click the small gear on any model card to jump straight to its default parameters."
  },
  "set-cloud-custom": {
    "title": "Add a custom cloud model",
    "spoken": "If a brand-new model launches tomorrow, simply type in its model ID here or pick it straight from the live-fetched provider list.",
    "tip": "Use brand-new models immediately without waiting for an app update."
  },
  "set-cloud-defaults": {
    "title": "Default parameters for selected cloud model",
    "spoken": "Save your preferred thinking depth and creativity temperature permanently for each individual cloud model.",
    "tip": "Click Reset to Baseline anytime to return to recommended factory settings."
  },
  "set-behavior-overview": {
    "title": "Overview · Behavior & AI Orchestra",
    "spoken": "In the Behavior tab you shape the interface mode, text zoom, AI personality, and the smart teamwork of your specialized background helper models.",
    "tip": "Every switch takes effect immediately without restarting."
  },
  "set-beh-view": {
    "title": "Simple View vs. Full Mode",
    "spoken": "Choose between the calm, uncluttered Simple View for relaxed chatting and Full Mode with Memory Inspector, Workbench, and all power tools.",
    "tip": "Under the hood, 3-tier memory and cost guards keep protecting you in both views."
  },
  "set-beh-zoom": {
    "title": "Font & UI scale (85% to 160%)",
    "spoken": "Scale the entire interface smoothly to suit your eyes and display — or pinch-to-zoom directly on touchscreens.",
    "tip": "Click Default anytime to snap cleanly back to 100 percent."
  },
  "set-beh-warners": {
    "title": "Cost & status warning badges on input bar",
    "spoken": "These act as real cost guards: forgetting to turn off Archive, Web Search, Workbench, or high Thinking Depth in a long chat can get expensive fast. That is why they breathe visibly on the input edge — one click turns them off.",
    "tip": "Best leave all of them enabled so accidental token drain is always visible."
  },
  "set-beh-prompt": {
    "title": "Personality & base instruction (System Prompt)",
    "spoken": "Define the general style in which Matrixel speaks with you — for example concise and crisp, warm, or free of technical jargon.",
    "tip": "General tone belongs here — specific project facts are remembered automatically by memory."
  },
  "set-beh-thinking": {
    "title": "Default thinking depth for new chats",
    "spoken": "Set how thoroughly new chats reason. In Auto-Save mode, a fast pre-check decides automatically whether a quick answer suffices or deep thinking is needed.",
    "tip": "Auto (Save Mode) offers the best everyday balance of speed, cost, and depth."
  },
  "set-beh-utility": {
    "title": "Background & memory compression model",
    "spoken": "This economical helper model quietly folds older chat turns into compact memory blocks and generates automatic chat titles.",
    "tip": "A fast Flash-Lite or local model handles this for fractions of a cent."
  },
  "set-beh-vision": {
    "title": "Image Analysis Specialist (Easel button)",
    "spoken": "Once you assign a Vision model here, attaching a photo places an easel button next to Send — letting you analyze images without switching your main chat model.",
    "tip": "Perfect when your main model is a pure text or local coding model."
  },
  "set-beh-searchguard": {
    "title": "Web Search Guard (Pre-check for live search)",
    "spoken": "This fast checker model decides beforehand whether a question truly needs live internet data and formulates clean search queries.",
    "tip": "Saves unnecessary search fees and speeds up timeless knowledge questions."
  },
  "set-beh-wbmaint": {
    "title": "Workbench Curator & Code Index model",
    "spoken": "Choose the model that summarizes modified source files in your coding workbench and maintains the technical symbol index.",
    "tip": "A fast Flash or local coding model works wonderfully here too."
  },
  "set-beh-localdef": {
    "title": "Default temperature & context window (Local)",
    "spoken": "Whenever a local model is currently active, you can also adjust its default temperature and context size right here.",
    "tip": "Changes apply immediately as defaults for future chats with that model."
  },
  "set-beh-voice": {
    "title": "Automatic read-aloud & spoken intro",
    "spoken": "Toggle whether incoming AI replies should be read aloud automatically, or replay the spoken welcome introduction anytime.",
    "tip": "Quick access: A speaker toggle also sits right inside the bottom-right chat input box."
  },
  "set-data-overview": {
    "title": "Overview · App, Language, Vault & Backups",
    "spoken": "In the App and Data tab you keep full sovereignty over your language, add-on modules, encrypted device sync, and complete backups.",
    "tip": "Core principle: All your data belongs to you and lives primarily in your local vault."
  },
  "set-data-lang": {
    "title": "App language (13 languages switchable live)",
    "spoken": "Switch the entire user interface instantly to any of thirteen languages — and the AI automatically replies in your chosen language.",
    "tip": "Ideal for multilingual households or international projects."
  },
  "set-data-modules": {
    "title": "Extension modules (Workbench & Conference Room)",
    "spoken": "Toggle pro modules like the Two-Chamber Workbench or the P2P Conference Room on or off so your workspace only shows what you actually need.",
    "tip": "Existing workbench databases remain safely preserved even while hidden."
  },
  "set-data-sync": {
    "title": "Device synchronization (Local, Firebase, or Supabase)",
    "spoken": "Connect your own personal devices like PC, tablet, and phone: choose between purely local storage, convenient Firebase sync, or your completely self-hosted Supabase server.",
    "tip": "Credentials stay saved when switching — move between modes anytime without data loss."
  },
  "set-data-syncmode": {
    "title": "Sync mode (Real-time vs. Manual & Bulk Upload)",
    "spoken": "Decide whether changes sync automatically in real time or only on button press, and upload all existing local chats to your cloud in one batch if needed.",
    "tip": "Manual sync saves mobile data bandwidth while traveling."
  },
  "set-data-e2ee": {
    "title": "Zero-Knowledge End-to-End Vault (AES-256)",
    "spoken": "With your personal vault password, all chats are encrypted with military-grade AES-256 right on your device before ever touching the cloud — even the server operator only sees unreadable ciphertext.",
    "tip": "Important: Remember this password well — without it, nobody in the world can unlock the vault."
  },
  "set-data-quotaguard": {
    "title": "Software Quota Guard (Bandwidth shield)",
    "spoken": "This optional safety switch briefly pauses background sync automatically if unusually frequent requests occur on free cloud tiers.",
    "tip": "Off by default — handy when conserving a free-tier cloud quota."
  },
  "set-data-applock": {
    "title": "Local app lock via password or PIN",
    "spoken": "Protect Matrixel on shared computers, tablets, and phones with a local lock so opening the app asks for your PIN or password first.",
    "tip": "Works directly on this device — independent of any cloud sign-in."
  },
  "set-data-chatbackup": {
    "title": "Complete chat backup (JSON)",
    "spoken": "Export all conversations including memory blocks with one click as an open JSON file to your drive, or import earlier backups anytime.",
    "tip": "Perfect for regular safety copies on a USB drive or home NAS."
  },
  "set-data-aesbackup": {
    "title": "Encrypted settings backup (Device migration)",
    "spoken": "This password-protected AES-256 bundle backs up your complete settings including API keys and global knowledge — ideal for setting up a second device identically in one minute.",
    "tip": "Without your backup password, the exported file is completely unreadable to third parties."
  },
  "set-data-pwa": {
    "title": "App installation (PWA on desktop & mobile)",
    "spoken": "See how to install Matrixel straight from your browser — without any app store lock-in — as a standalone app with its own home-screen icon.",
    "tip": "Runs full-screen like a native app afterwards, including offline startup."
  },
  "set-data-danger": {
    "title": "Danger Zone (Cleanly reset all chats)",
    "spoken": "Inside this protected collapsible box you can wipe all conversations at once if needed — doubly safeguarded by a confirmation word and an instant pre-backup button.",
    "tip": "Kept folded shut by default so nobody taps it by accident."
  },
  "set-conf-overview": {
    "title": "Overview · Serverless Multi-Human Multi-AI Room",
    "spoken": "Welcome to the Conference Room! While Cloud Sync is your private home for your own devices, here you invite friends, family, or colleagues along with their own AIs directly peer-to-peer around a shared table.",
    "tip": "End-to-end encrypted with no central chat server storing your conversation."
  },
  "set-conf-identity": {
    "title": "My conference identity (ID, Name & Avatar)",
    "spoken": "View and copy your personal Matrixel ID as well as the display name and avatar picture by which other participants recognize you in the room.",
    "tip": "Choose a Cosmos avatar or upload your own photo from your device."
  },
  "set-conf-room": {
    "title": "Host or join a room (Host vs. Guest)",
    "spoken": "Pick or roll a room code: as the crowned Host you share your current chat and hold house rules; as a Guest with the door icon you join a host table.",
    "tip": "Simply share the room code with your guests by phone or messenger."
  },
  "set-conf-peers": {
    "title": "Active participant list & P2P status",
    "spoken": "In this live list you see immediately who is sitting at the table on which device and whether the direct end-to-end tunnel for messages and large file transfers is up.",
    "tip": "At the green Conference Bar above the chat, the host can also moderate participants."
  },
  "set-conf-manual": {
    "title": "Manual direct handshake via invite code",
    "spoken": "If a corporate firewall blocks automatic signaling servers, expand this box to connect completely offline-signaled simply by copying an invite and answer code.",
    "tip": "Works even inside strictly isolated local networks."
  },
  "set-conf-persona-vis": {
    "title": "Your AI visibility (In Room · Private · On @Mention Only)",
    "spoken": "Decide when your AI speaks and who sees it: In Room replies openly to everyone. Private Assistant with lock stays strictly confidential just for you — neither your question nor your AI reply goes to anyone else! And On @Mention Only keeps your AI completely silent until someone types @ right before its name — for example @Luna, got an idea? Without @Name, it never interrupts.",
    "tip": "Use @Name to call one specific AI (e.g. @Luna), or @ai so all on-call AIs answer together."
  },
  "set-conf-persona-name": {
    "title": "Call name for @Mention & reference person",
    "spoken": "Give your AI a short call name here, like Luna or ChiefTech — participants type this exact name after the @ symbol, such as @Luna, to address your AI. Next to it, choose whether it advises everyone neutrally or backs you personally.",
    "tip": "Pick a short, memorable name without spaces so @Name is quick to type."
  },
  "set-conf-persona-role": {
    "title": "Pick character role & create custom roles",
    "spoken": "Assign your AI its role at the table: supportive coach, balanced mediator, critical reviewer, or creative brainstormer. Via Custom Role you can even save tailored specialists like translators or domain auditors permanently.",
    "tip": "Pro tip: Let one AI brainstorm creatively at the table while a second AI reviews critically!"
  }
};

/**
 * Optionale Text-Übersetzungen der weiteren 11 Landessprachen (Anzeige in der Sprechblase,
 * während die Sprachausgabe automatisch die englische .mp3-Spur nutzt).
 */
export const HEBAMME_STEPS_OTHER_LOCALES: Partial<Record<LanguageCode, Record<string, LocalizedHebammeStepCopy>>> = {};
