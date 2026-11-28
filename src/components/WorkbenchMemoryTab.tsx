import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  Clock,
  Code2,
  Copy,
  Database,
  Download,
  FileCode2,
  FolderOpen,
  History,
  Loader2,
  RotateCcw,
  Search,
  Upload,
  Wrench,
  X,
} from 'lucide-react';
import {
  getSourceById,
  getVersionsForPath,
  getWorkbenchDbStats,
  loadWorkbenchDb,
  restoreSourceVersionToProject,
  subscribeWorkbenchDbChange,
  type WorkbenchDatabase,
  type WorkbenchSourceRecord,
  type WorkbenchStenoBlock,
} from '../modules/workbench/workbenchDb';
import {
  ingestUploadedFileList,
  scanProjectFromServer,
  type WorkbenchIngestProgress,
} from '../modules/workbench/codeIngestor';
import { exportFileCrossPlatform } from '../utils/exportFile';
import { useTranslation } from '../i18n/LanguageContext';

interface WorkbenchMemoryTabProps {
  isActive: boolean;
}

const WORKBENCH_MEMORY_WINDOW_KEY = 'matrixel_wb_window_v2';
const WORKBENCH_CHUNK_SIZE_KEY = 'matrixel_wb_chunk_v2';
const LEGACY_WORKBENCH_MEMORY_WINDOW_KEY = 'matrixel_workbench_memory_window';
const LEGACY_WORKBENCH_CHUNK_SIZE_KEY = 'matrixel_workbench_chunk_size';
const DEFAULT_WB_WINDOW = 5;
const DEFAULT_WB_CHUNK = 1;
const WORDS_PER_BOOK_PAGE = 300;
const TOKENS_PER_WORD = 1.35;

function countWordsInText(text: string): number {
  const trimmed = text.trim();
  return trimmed ? trimmed.split(/\s+/).length : 0;
}

function loadStoredInt(key: string, fallback: number, min: number, max: number): number {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    const parsed = Number.parseInt(raw, 10);
    if (Number.isNaN(parsed)) return fallback;
    return Math.max(min, Math.min(max, parsed));
  } catch {
    return fallback;
  }
}

function renderHighlightedSummaryLine(line: string, lineIdx: number): React.ReactNode {
  const parts = line.split(/(\[Z\.\d+\])/g);
  return (
    <div key={lineIdx} className="leading-relaxed">
      {parts.map((part, idx) =>
        /^\[Z\.\d+\]$/.test(part) ? (
          <span
            key={idx}
            className="inline-block rounded bg-[var(--lumina-accent-soft)]/70 px-1 py-0.2 font-mono text-[11px] font-semibold text-[var(--lumina-accent-text)] mx-0.5"
          >
            {part}
          </span>
        ) : (
          <React.Fragment key={idx}>{part}</React.Fragment>
        )
      )}
    </div>
  );
}

interface WbTabI18n {
  headerTitle: string;
  headerDesc: string;
  vaultDiskIdb: string;
  idbActive: string;
  scanBtn: string;
  scanningBtn: string;
  dropFilesBtn: string;
  pickFolderBtn: string;
  exportDbBtn: string;
  slidingWindowLabel: string;
  chunkSizeLabel: string;
  recommendation: string;
  defaultBtn: string;
  stenoBlocks: string;
  indexedFiles: string;
  codeVersions: string;
  symbolsFunc: string;
  linesOfCode: string;
  statsTitle: string;
  tokensPerCall: string;
  efficiencyTitle: string;
  codeVolumeTitle: string;
  lines: string;
  bookPages: string;
  wordsRawVolume: string;
  archiveTitle: string;
  activeFiles: string;
  versions: string;
  olderVersionsVault: string;
  symbolIndexTitle: string;
  indexedSymbols: string;
  searchPlaceholder: string;
  latest: string;
  backup: string;
  copy: string;
  copied: string;
}

const WB_TAB_I18N: Record<string, WbTabI18n> = {
  de: {
    headerTitle: '🛠️ Isolierte Werkbank-Datenbank (Code-Archiv & Stenogramme)',
    headerDesc:
      'Vollständig vom Chat-Verlauf getrennt. Jede Datei wird mit Zeilennummer-Symbolindex [Z.xxx] erfasst und versioniert – ältere Versionen bleiben als Backup erhalten.',
    vaultDiskIdb: 'Tresor-Festplatte + IndexedDB',
    idbActive: 'IndexedDB Aktiv',
    scanBtn: '📥 Quellcode aus Projekt einlesen / aktualisieren',
    scanningBtn: 'Lese Projekt ein…',
    dropFilesBtn: '📁 Dateien / ZIP einwerfen',
    pickFolderBtn: 'Ordner wählen',
    exportDbBtn: '📦 Werkbank-DB exportieren',
    slidingWindowLabel: 'Sliding-Window-Größe (N Werkbank-Schritte im Direkt-Fokus)',
    chunkSizeLabel: 'Chunk-Größe (Blockweise Komprimierung pro Stenoblock)',
    recommendation:
      'Empfehlung für präzises Code-Inhaltsverzeichnis: Direkt-Fokus 5 • Paketgröße 1 (1 Schritt = 1 Stenoblock)',
    defaultBtn: 'Standard (5 / 1)',
    stenoBlocks: 'Stenoblöcke',
    indexedFiles: 'Erfasste Dateien',
    codeVersions: 'Code-Versionen',
    symbolsFunc: 'Symbole / Funk.',
    linesOfCode: 'Code-Zeilen',
    statsTitle: '📈 Werkbank-Statistik & Effizienz-Bilanz',
    tokensPerCall: 'Tokens/Aufruf',
    efficiencyTitle: '⚡ Werkbank-Wirkungsgrad (Token-Ersparnis pro Aufruf)',
    codeVolumeTitle: '📚 Code-Umfang',
    lines: 'Zeilen',
    bookPages: 'Buchseiten',
    wordsRawVolume: 'Wörter • Roh-Umfang:',
    archiveTitle: '🗂️ Datei- & Versions-Archiv',
    activeFiles: 'aktive Dateien',
    versions: 'Versionen',
    olderVersionsVault: 'ältere Versionen als Backup im Tresor',
    symbolIndexTitle: '🧭 Symbol- & Funktions-Index',
    indexedSymbols: 'erfasste Symbole',
    searchPlaceholder: 'Nach Datei, Funktion, Route oder SRC-ID suchen…',
    latest: 'Aktuell',
    backup: 'Backup',
    copy: 'Kopieren',
    copied: 'Kopiert',
  },
  en: {
    headerTitle: '🛠️ Isolated Workbench Database (Code Archive & Stenograms)',
    headerDesc:
      'Completely isolated from chat history. Every source file is indexed with line-number symbols [Z.xxx] and versioned non-destructively.',
    vaultDiskIdb: 'Local Vault Disk + IndexedDB',
    idbActive: 'IndexedDB Active',
    scanBtn: '📥 Scan / Update Project Source Code',
    scanningBtn: 'Scanning project…',
    dropFilesBtn: '📁 Drop Files / ZIP',
    pickFolderBtn: 'Pick Folder',
    exportDbBtn: '📦 Export Workbench DB',
    slidingWindowLabel: 'Sliding Window Size (N workbench steps in direct focus)',
    chunkSizeLabel: 'Chunk Size (Stepwise compression per steno block)',
    recommendation:
      'Recommendation for precise code index: Direct Focus 5 • Chunk Size 1 (1 step = 1 steno block)',
    defaultBtn: 'Default (5 / 1)',
    stenoBlocks: 'Steno Blocks',
    indexedFiles: 'Indexed Files',
    codeVersions: 'Code Versions',
    symbolsFunc: 'Symbols / Func.',
    linesOfCode: 'Lines of Code',
    statsTitle: '📈 Workbench Statistics & Efficiency Balance',
    tokensPerCall: 'tokens/call',
    efficiencyTitle: '⚡ Workbench Efficiency (Token savings per call)',
    codeVolumeTitle: '📚 Code Volume',
    lines: 'lines',
    bookPages: 'book pages',
    wordsRawVolume: 'words • Raw volume:',
    archiveTitle: '🗂️ File & Version Archive',
    activeFiles: 'active files',
    versions: 'versions',
    olderVersionsVault: 'older versions backed up in vault',
    symbolIndexTitle: '🧭 Symbol & Function Index',
    indexedSymbols: 'indexed symbols',
    searchPlaceholder: 'Search by file, function, route, or SRC-ID…',
    latest: 'Latest',
    backup: 'Backup',
    copy: 'Copy',
    copied: 'Copied',
  },
  fr: {
    headerTitle: '🛠️ Base de données isolée de l’Atelier (Archives de code & Sténogrammes)',
    headerDesc:
      'Totalement isolée de l’historique de chat. Chaque fichier est indexé avec numéros de ligne [Z.xxx] et versionné avec sauvegarde.',
    vaultDiskIdb: 'Disque Coffre + IndexedDB',
    idbActive: 'IndexedDB Actif',
    scanBtn: '📥 Scanner / Mettre à jour le code source',
    scanningBtn: 'Analyse du projet…',
    dropFilesBtn: '📁 Déposer fichiers / ZIP',
    pickFolderBtn: 'Choisir dossier',
    exportDbBtn: '📦 Exporter BD Atelier',
    slidingWindowLabel: 'Taille de fenêtre glissante (N étapes en focus direct)',
    chunkSizeLabel: 'Taille de bloc (Compression par bloc sténo)',
    recommendation:
      'Recommandation pour un index précis : Focus direct 5 • Taille 1 (1 étape = 1 bloc sténo)',
    defaultBtn: 'Défaut (5 / 1)',
    stenoBlocks: 'Blocs sténo',
    indexedFiles: 'Fichiers indexés',
    codeVersions: 'Versions de code',
    symbolsFunc: 'Symboles / Fonct.',
    linesOfCode: 'Lignes de code',
    statsTitle: '📈 Statistiques de l’Atelier & Bilan d’efficacité',
    tokensPerCall: 'tokens/appel',
    efficiencyTitle: '⚡ Efficacité de l’Atelier (Économie de tokens par appel)',
    codeVolumeTitle: '📚 Volume de code',
    lines: 'lignes',
    bookPages: 'pages de livre',
    wordsRawVolume: 'mots • Volume brut :',
    archiveTitle: '🗂️ Archives de fichiers & versions',
    activeFiles: 'fichiers actifs',
    versions: 'versions',
    olderVersionsVault: 'anciennes versions sauvegardées dans le coffre',
    symbolIndexTitle: '🧭 Index des symboles & fonctions',
    indexedSymbols: 'symboles indexés',
    searchPlaceholder: 'Rechercher par fichier, fonction, route ou SRC-ID…',
    latest: 'Actuel',
    backup: 'Sauvegarde',
    copy: 'Copier',
    copied: 'Copié',
  },
  es: {
    headerTitle: '🛠️ Base de datos aislada del Taller (Archivo de código y Estenogramas)',
    headerDesc:
      'Totalmente separada del historial de chat. Cada archivo se indexa con números de línea [Z.xxx] y versiones de respaldo.',
    vaultDiskIdb: 'Disco Bóveda + IndexedDB',
    idbActive: 'IndexedDB Activo',
    scanBtn: '📥 Escanear / Actualizar código fuente del proyecto',
    scanningBtn: 'Escaneando proyecto…',
    dropFilesBtn: '📁 Soltar archivos / ZIP',
    pickFolderBtn: 'Elegir carpeta',
    exportDbBtn: '📦 Exportar BD del Taller',
    slidingWindowLabel: 'Tamaño de ventana deslizante (N pasos en foco directo)',
    chunkSizeLabel: 'Tamaño de bloque (Compresión por bloque esteno)',
    recommendation:
      'Recomendación para índice de código preciso: Foco directo 5 • Tamaño 1 (1 paso = 1 bloque)',
    defaultBtn: 'Estándar (5 / 1)',
    stenoBlocks: 'Bloques esteno',
    indexedFiles: 'Archivos indexados',
    codeVersions: 'Versiones de código',
    symbolsFunc: 'Símbolos / Func.',
    linesOfCode: 'Líneas de código',
    statsTitle: '📈 Estadísticas del Taller y Balance de Eficiencia',
    tokensPerCall: 'tokens/llamada',
    efficiencyTitle: '⚡ Eficiencia del Taller (Ahorro de tokens por llamada)',
    codeVolumeTitle: '📚 Volumen de código',
    lines: 'líneas',
    bookPages: 'páginas de libro',
    wordsRawVolume: 'palabras • Volumen bruto:',
    archiveTitle: '🗂️ Archivo de archivos y versiones',
    activeFiles: 'archivos activos',
    versions: 'versiones',
    olderVersionsVault: 'versiones anteriores respaldadas en bóveda',
    symbolIndexTitle: '🧭 Índice de símbolos y funciones',
    indexedSymbols: 'símbolos indexados',
    searchPlaceholder: 'Buscar por archivo, función, ruta o SRC-ID…',
    latest: 'Actual',
    backup: 'Respaldo',
    copy: 'Copiar',
    copied: 'Copiado',
  },
  it: {
    headerTitle: '🛠️ Database isolato dell’Officina (Archivio codice e Stenogrammi)',
    headerDesc:
      'Completamente separato dalla cronologia chat. Ogni file è indicizzato con numeri di riga [Z.xxx] e versionato con backup.',
    vaultDiskIdb: 'Disco Caveau + IndexedDB',
    idbActive: 'IndexedDB Attivo',
    scanBtn: '📥 Scansiona / Aggiorna codice sorgente del progetto',
    scanningBtn: 'Scansione progetto…',
    dropFilesBtn: '📁 Rilascia file / ZIP',
    pickFolderBtn: 'Scegli cartella',
    exportDbBtn: '📦 Esporta DB Officina',
    slidingWindowLabel: 'Dimensione finestra mobile (N passaggi in focus diretto)',
    chunkSizeLabel: 'Dimensione blocco (Compressione per blocco steno)',
    recommendation:
      'Consiglio per indice codice preciso: Focus diretto 5 • Blocco 1 (1 passaggio = 1 blocco)',
    defaultBtn: 'Predefinito (5 / 1)',
    stenoBlocks: 'Blocchi steno',
    indexedFiles: 'File indicizzati',
    codeVersions: 'Versioni codice',
    symbolsFunc: 'Simboli / Funz.',
    linesOfCode: 'Righe di codice',
    statsTitle: '📈 Statistiche Officina e Bilancio di Efficienza',
    tokensPerCall: 'token/chiamata',
    efficiencyTitle: '⚡ Efficienza Officina (Risparmio token per chiamata)',
    codeVolumeTitle: '📚 Volume codice',
    lines: 'righe',
    bookPages: 'pagine di libro',
    wordsRawVolume: 'parole • Volume grezzo:',
    archiveTitle: '🗂️ Archivio file e versioni',
    activeFiles: 'file attivi',
    versions: 'versioni',
    olderVersionsVault: 'versioni precedenti salvate nel caveau',
    symbolIndexTitle: '🧭 Indice simboli e funzioni',
    indexedSymbols: 'simboli indicizzati',
    searchPlaceholder: 'Cerca per file, funzione, route o SRC-ID…',
    latest: 'Attuale',
    backup: 'Backup',
    copy: 'Copia',
    copied: 'Copiato',
  },
  nl: {
    headerTitle: '🛠️ Geïsoleerde Werkbank-database (Code-archief & Stenogrammen)',
    headerDesc:
      'Volledig gescheiden van chatgeschiedenis. Elk bestand wordt met regelnummer-symbolen [Z.xxx] geïndexeerd en geversioneerd.',
    vaultDiskIdb: 'Kluis-schijf + IndexedDB',
    idbActive: 'IndexedDB Actief',
    scanBtn: '📥 Broncode uit project inlezen / bijwerken',
    scanningBtn: 'Project scannen…',
    dropFilesBtn: '📁 Bestanden / ZIP slepen',
    pickFolderBtn: 'Map kiezen',
    exportDbBtn: '📦 Werkbank-DB exporteren',
    slidingWindowLabel: 'Sliding-Window-grootte (N werkbank-stappen in directe focus)',
    chunkSizeLabel: 'Chunk-grootte (Bloksgewijze compressie per stenoblok)',
    recommendation:
      'Aanbeveling voor exacte code-index: Directe focus 5 • Pakketgrootte 1 (1 stap = 1 stenoblok)',
    defaultBtn: 'Standaard (5 / 1)',
    stenoBlocks: 'Stenoblokken',
    indexedFiles: 'Geïndexeerde bestanden',
    codeVersions: 'Code-versies',
    symbolsFunc: 'Symbolen / Func.',
    linesOfCode: 'Coderegels',
    statsTitle: '📈 Werkbank-statistiek & Efficiëntiebalans',
    tokensPerCall: 'tokens/aanroep',
    efficiencyTitle: '⚡ Werkbank-rendement (Tokenbesparing per aanroep)',
    codeVolumeTitle: '📚 Code-omvang',
    lines: 'regels',
    bookPages: 'boekpagina’s',
    wordsRawVolume: 'woorden • Ruwe omvang:',
    archiveTitle: '🗂️ Bestands- & Versie-archief',
    activeFiles: 'actieve bestanden',
    versions: 'versies',
    olderVersionsVault: 'oudere versies als back-up in kluis',
    symbolIndexTitle: '🧭 Symbool- & Functie-index',
    indexedSymbols: 'geïndexeerde symbolen',
    searchPlaceholder: 'Zoeken op bestand, functie, route of SRC-ID…',
    latest: 'Actueel',
    backup: 'Back-up',
    copy: 'Kopiëren',
    copied: 'Gekopieerd',
  },
  pl: {
    headerTitle: '🛠️ Izolowana baza danych Warsztatu (Archiwum kodu i Stenogramy)',
    headerDesc:
      'Całkowicie oddzielona od historii czatu. Każdy plik jest indeksowany z numerami linii [Z.xxx] i wersjonowany z kopią zapasową.',
    vaultDiskIdb: 'Dysk Skarbca + IndexedDB',
    idbActive: 'IndexedDB Aktywne',
    scanBtn: '📥 Wczytaj / Zaktualizuj kod źródłowy projektu',
    scanningBtn: 'Skanowanie projektu…',
    dropFilesBtn: '📁 Upuść pliki / ZIP',
    pickFolderBtn: 'Wybierz folder',
    exportDbBtn: '📦 Eksportuj bazę Warsztatu',
    slidingWindowLabel: 'Rozmiar okna przesuwnego (N kroków warsztatu w bezpośrednim fokusie)',
    chunkSizeLabel: 'Rozmiar paczki (Kompresja blokowa na stenoblok)',
    recommendation:
      'Zalecenie dla dokładnego indeksu kodu: Fokus 5 • Paczka 1 (1 krok = 1 stenoblok)',
    defaultBtn: 'Domyślne (5 / 1)',
    stenoBlocks: 'Stenobloki',
    indexedFiles: 'Zindeksowane pliki',
    codeVersions: 'Wersje kodu',
    symbolsFunc: 'Symbole / Funk.',
    linesOfCode: 'Linie kodu',
    statsTitle: '📈 Statystyki Warsztatu i Bilans Wydajności',
    tokensPerCall: 'tokenów/wywołanie',
    efficiencyTitle: '⚡ Wydajność Warsztatu (Oszczędność tokenów na wywołanie)',
    codeVolumeTitle: '📚 Objętość kodu',
    lines: 'linii',
    bookPages: 'stron książki',
    wordsRawVolume: 'słów • Surowa objętość:',
    archiveTitle: '🗂️ Archiwum plików i wersji',
    activeFiles: 'aktywnych plików',
    versions: 'wersji',
    olderVersionsVault: 'starszych wersji jako kopia w skarbcu',
    symbolIndexTitle: '🧭 Indeks symboli i funkcji',
    indexedSymbols: 'zindeksowanych symboli',
    searchPlaceholder: 'Szukaj według pliku, funkcji, ścieżki lub SRC-ID…',
    latest: 'Aktualna',
    backup: 'Kopia',
    copy: 'Kopiuj',
    copied: 'Skopiowano',
  },
  pt: {
    headerTitle: '🛠️ Banco de Dados Isolado da Oficina (Arquivo de Código e Estenogramas)',
    headerDesc:
      'Totalmente separado do histórico de chat. Cada arquivo é indexado com números de linha [Z.xxx] e versionado com backup.',
    vaultDiskIdb: 'Disco do Cofre + IndexedDB',
    idbActive: 'IndexedDB Ativo',
    scanBtn: '📥 Escanear / Atualizar código-fonte do projeto',
    scanningBtn: 'Escaneando projeto…',
    dropFilesBtn: '📁 Soltar arquivos / ZIP',
    pickFolderBtn: 'Escolher pasta',
    exportDbBtn: '📦 Exportar BD da Oficina',
    slidingWindowLabel: 'Tamanho da janela deslizante (N passos em foco direto)',
    chunkSizeLabel: 'Tamanho do bloco (Compressão por bloco esteno)',
    recommendation:
      'Recomendação para índice preciso: Foco direto 5 • Bloco 1 (1 passo = 1 bloco esteno)',
    defaultBtn: 'Padrão (5 / 1)',
    stenoBlocks: 'Blocos esteno',
    indexedFiles: 'Arquivos indexados',
    codeVersions: 'Versões de código',
    symbolsFunc: 'Símbolos / Funç.',
    linesOfCode: 'Linhas de código',
    statsTitle: '📈 Estatísticas da Oficina e Balanço de Eficiência',
    tokensPerCall: 'tokens/chamada',
    efficiencyTitle: '⚡ Eficiência da Oficina (Economia de tokens por chamada)',
    codeVolumeTitle: '📚 Volume de código',
    lines: 'linhas',
    bookPages: 'páginas de livro',
    wordsRawVolume: 'palavras • Volume bruto:',
    archiveTitle: '🗂️ Arquivo de arquivos e versões',
    activeFiles: 'arquivos ativos',
    versions: 'versões',
    olderVersionsVault: 'versões anteriores salvas no cofre',
    symbolIndexTitle: '🧭 Índice de símbolos e funções',
    indexedSymbols: 'símbolos indexados',
    searchPlaceholder: 'Pesquisar por arquivo, função, rota ou SRC-ID…',
    latest: 'Atual',
    backup: 'Backup',
    copy: 'Copiar',
    copied: 'Copiado',
  },
  ru: {
    headerTitle: '🛠️ Изолированная БД Мастерской (Архив кода и Стенограммы)',
    headerDesc:
      'Полностью отделена от истории чата. Каждый файл индексируется с номерами строк [Z.xxx] и версионируется с резервной копией.',
    vaultDiskIdb: 'Диск Сейфа + IndexedDB',
    idbActive: 'IndexedDB Активна',
    scanBtn: '📥 Сканировать / Обновить исходный код проекта',
    scanningBtn: 'Сканирование проекта…',
    dropFilesBtn: '📁 Загрузить файлы / ZIP',
    pickFolderBtn: 'Выбрать папку',
    exportDbBtn: '📦 Экспорт БД Мастерской',
    slidingWindowLabel: 'Размер скользящего окна (N шагов мастерской в прямом фокусе)',
    chunkSizeLabel: 'Размер пакета (Пошаговое сжатие в стеноблок)',
    recommendation:
      'Рекомендация для точного индекса кода: Прямой фокус 5 • Пакет 1 (1 шаг = 1 стеноблок)',
    defaultBtn: 'Стандарт (5 / 1)',
    stenoBlocks: 'Стеноблоки',
    indexedFiles: 'Файлы в индексе',
    codeVersions: 'Версии кода',
    symbolsFunc: 'Символы / Функ.',
    linesOfCode: 'Строки кода',
    statsTitle: '📈 Статистика Мастерской и Баланс Эффективности',
    tokensPerCall: 'токенов/вызов',
    efficiencyTitle: '⚡ КПД Мастерской (Экономия токенов за вызов)',
    codeVolumeTitle: '📚 Объём кода',
    lines: 'строк',
    bookPages: 'книжных стр.',
    wordsRawVolume: 'слов • Сырой объём:',
    archiveTitle: '🗂️ Архив файлов и версий',
    activeFiles: 'активных файлов',
    versions: 'версий',
    olderVersionsVault: 'старых версий сохранено в сейфе',
    symbolIndexTitle: '🧭 Индекс символов и функций',
    indexedSymbols: 'символов в индексе',
    searchPlaceholder: 'Поиск по файлу, функции, маршруту или SRC-ID…',
    latest: 'Актуальная',
    backup: 'Бэкап',
    copy: 'Копировать',
    copied: 'Скопировано',
  },
  uk: {
    headerTitle: '🛠️ Ізольована БД Майстерні (Архів коду та Стенограми)',
    headerDesc:
      'Повністю відокремлена від історії чату. Кожен файл індексується з номерами рядків [Z.xxx] та версіонується з резервною копією.',
    vaultDiskIdb: 'Диск Сховища + IndexedDB',
    idbActive: 'IndexedDB Активна',
    scanBtn: '📥 Сканувати / Оновити вихідний код проєкту',
    scanningBtn: 'Сканування проєкту…',
    dropFilesBtn: '📁 Завантажити файли / ZIP',
    pickFolderBtn: 'Обрати теку',
    exportDbBtn: '📦 Експорт БД Майстерні',
    slidingWindowLabel: 'Розмір ковзного вікна (N кроків майстерні у прямому фокусі)',
    chunkSizeLabel: 'Розмір пакета (Покрокове стиснення у стеноблок)',
    recommendation:
      'Рекомендація для точного індексу коду: Прямий фокус 5 • Пакет 1 (1 крок = 1 стеноблок)',
    defaultBtn: 'Стандарт (5 / 1)',
    stenoBlocks: 'Стеноблоки',
    indexedFiles: 'Файли в індексі',
    codeVersions: 'Версії коду',
    symbolsFunc: 'Символи / Функ.',
    linesOfCode: 'Рядки коду',
    statsTitle: '📈 Статистика Майстерні та Баланс Ефективності',
    tokensPerCall: 'токенів/виклик',
    efficiencyTitle: '⚡ ККД Майстерні (Економія токенів за виклик)',
    codeVolumeTitle: '📚 Обсяг коду',
    lines: 'рядків',
    bookPages: 'книжкових стор.',
    wordsRawVolume: 'слів • Сирий обсяг:',
    archiveTitle: '🗂️ Архів файлів та версій',
    activeFiles: 'активних файлів',
    versions: 'версій',
    olderVersionsVault: 'старих версій збережено у сховищі',
    symbolIndexTitle: '🧭 Індекс символів та функцій',
    indexedSymbols: 'символів в індексі',
    searchPlaceholder: 'Пошук за файлом, функцією, маршрутом або SRC-ID…',
    latest: 'Актуальна',
    backup: 'Бекап',
    copy: 'Копіювати',
    copied: 'Скопійовано',
  },
  tr: {
    headerTitle: '🛠️ İzole Atölye Veritabanı (Kod Arşivi ve Stenogramlar)',
    headerDesc:
      'Sohbet geçmişinden tamamen bağımsızdır. Her kaynak dosya satır numaralı sembollerle [Z.xxx] indekslenir ve yedekli olarak sürümlenir.',
    vaultDiskIdb: 'Kasa Diski + IndexedDB',
    idbActive: 'IndexedDB Aktif',
    scanBtn: '📥 Proje Kaynak Kodunu Tara / Güncelle',
    scanningBtn: 'Proje taranıyor…',
    dropFilesBtn: '📁 Dosya / ZIP Bırak',
    pickFolderBtn: 'Klasör Seç',
    exportDbBtn: '📦 Atölye VT Dışa Aktar',
    slidingWindowLabel: 'Kayan Pencere Boyutu (Doğrudan odaktaki N atölye adımı)',
    chunkSizeLabel: 'Yığın Boyutu (Steno bloğu başına kademeli sıkıştırma)',
    recommendation:
      'Hassas kod dizini için öneri: Doğrudan Odak 5 • Yığın Boyutu 1 (1 adım = 1 steno bloğu)',
    defaultBtn: 'Varsayılan (5 / 1)',
    stenoBlocks: 'Steno Blokları',
    indexedFiles: 'İndekslenen Dosyalar',
    codeVersions: 'Kod Sürümleri',
    symbolsFunc: 'Sembol / Fonk.',
    linesOfCode: 'Kod Satırları',
    statsTitle: '📈 Atölye İstatistikleri ve Verimlilik Bilançosu',
    tokensPerCall: 'token/çağrı',
    efficiencyTitle: '⚡ Atölye Verimliliği (Çağrı başına token tasarrufu)',
    codeVolumeTitle: '📚 Kod Hacmi',
    lines: 'satır',
    bookPages: 'kitap sayfası',
    wordsRawVolume: 'kelime • Ham hacim:',
    archiveTitle: '🗂️ Dosya ve Sürüm Arşivi',
    activeFiles: 'aktif dosya',
    versions: 'sürüm',
    olderVersionsVault: 'eski sürüm kasada yedeklendi',
    symbolIndexTitle: '🧭 Sembol ve Fonksiyon Dizini',
    indexedSymbols: 'indekslenen sembol',
    searchPlaceholder: 'Dosya, fonksiyon, rota veya SRC-ID ile ara…',
    latest: 'Güncel',
    backup: 'Yedek',
    copy: 'Kopyala',
    copied: 'Kopyalandı',
  },
  ja: {
    headerTitle: '🛠️ 独立ワークベンチDB (コードアーカイブ & 速記ブロック)',
    headerDesc:
      'チャット履歴から完全に分離されています。すべてのソースファイルは行番号シンボル [Z.xxx] 付きで索引付けされ、非破壊でバージョン管理されます。',
    vaultDiskIdb: 'ローカル保管庫ディスク + IndexedDB',
    idbActive: 'IndexedDB 有効',
    scanBtn: '📥 プロジェクトのソースコードをスキャン / 更新',
    scanningBtn: 'プロジェクトをスキャン中…',
    dropFilesBtn: '📁 ファイル / ZIPをドロップ',
    pickFolderBtn: 'フォルダ選択',
    exportDbBtn: '📦 ワークベンチDB出力',
    slidingWindowLabel: 'スライディングウィンドウ (直接フォーカスするNステップ)',
    chunkSizeLabel: 'チャンクサイズ (ステノブロック単位の圧縮)',
    recommendation:
      '正確なコード索引の推奨設定: 直接フォーカス 5 • チャンク 1 (1ステップ = 1ブロック)',
    defaultBtn: '標準 (5 / 1)',
    stenoBlocks: 'ステノブロック',
    indexedFiles: '登録ファイル数',
    codeVersions: 'コード版数',
    symbolsFunc: 'シンボル / 関数',
    linesOfCode: 'コード行数',
    statsTitle: '📈 ワークベンチ統計 & 効率バランス',
    tokensPerCall: 'トークン/回',
    efficiencyTitle: '⚡ ワークベンチ効率 (1回あたりのトークン節約率)',
    codeVolumeTitle: '📚 コード規模',
    lines: '行',
    bookPages: '冊ページ相当',
    wordsRawVolume: '語 • 生トークン量:',
    archiveTitle: '🗂️ ファイル & バージョン保管庫',
    activeFiles: '有効ファイル',
    versions: 'バージョン',
    olderVersionsVault: '個の旧バージョンを保管庫にバックアップ',
    symbolIndexTitle: '🧭 シンボル & 関数インデックス',
    indexedSymbols: '登録シンボル',
    searchPlaceholder: 'ファイル、関数、ルート、SRC-IDで検索…',
    latest: '最新',
    backup: 'バックアップ',
    copy: 'コピー',
    copied: 'コピー済',
  },
  zh: {
    headerTitle: '🛠️ 独立工作台数据库 (代码归档与速记块)',
    headerDesc:
      '与聊天记录完全隔离。每个源代码文件均带有行号符号索引 [Z.xxx] 并进行无损版本控制，旧版本作为备份保留。',
    vaultDiskIdb: '本地保险库磁盘 + IndexedDB',
    idbActive: 'IndexedDB 已启用',
    scanBtn: '📥 扫描 / 更新项目源代码',
    scanningBtn: '正在扫描项目…',
    dropFilesBtn: '📁 拖入文件 / ZIP',
    pickFolderBtn: '选择文件夹',
    exportDbBtn: '📦 导出工作台数据库',
    slidingWindowLabel: '滑动窗口大小 (直接聚焦的 N 个工作台步骤)',
    chunkSizeLabel: '分块大小 (每个速记块的压缩步数)',
    recommendation: '精确代码索引推荐设置：直接聚焦 5 • 分块大小 1 (1 步 = 1 个速记块)',
    defaultBtn: '默认 (5 / 1)',
    stenoBlocks: '速记块',
    indexedFiles: '已收录文件',
    codeVersions: '代码版本',
    symbolsFunc: '符号 / 函数',
    linesOfCode: '代码行数',
    statsTitle: '📈 工作台统计与效率平衡',
    tokensPerCall: 'Tokens/调用',
    efficiencyTitle: '⚡ 工作台效率 (每次调用节省的 Token 比例)',
    codeVolumeTitle: '📚 代码规模',
    lines: '行',
    bookPages: '书页',
    wordsRawVolume: '词 • 原始规模:',
    archiveTitle: '🗂️ 文件与版本归档',
    activeFiles: '个活动文件',
    versions: '个版本',
    olderVersionsVault: '个旧版本已备份在保险库中',
    symbolIndexTitle: '🧭 符号与函数索引',
    indexedSymbols: '个已收录符号',
    searchPlaceholder: '按文件、函数、路由或 SRC-ID 搜索…',
    latest: '最新',
    backup: '备份',
    copy: '复制',
    copied: '已复制',
  },
};

export const WorkbenchMemoryTab: React.FC<WorkbenchMemoryTabProps> = ({ isActive }) => {
  const { language, locale } = useTranslation();
  const tWb = WB_TAB_I18N[language] || WB_TAB_I18N.en;
  const l = (deText: string, enText: string) => (language === 'de' ? deText : enText);

  const [db, setDb] = useState<WorkbenchDatabase | null>(null);
  const [isLoadingDb, setIsLoadingDb] = useState(true);
  const [isScanning, setIsScanning] = useState(false);
  const [isRestoring, setIsRestoring] = useState(false);
  const [progress, setProgress] = useState<WorkbenchIngestProgress | null>(null);
  const [statusMessage, setStatusMessage] = useState<{
    ok: boolean;
    text: string;
  } | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [openViewer, setOpenViewer] = useState<{
    blockId: number;
    sourceId: string;
    highlightLine?: number;
  } | null>(null);
  const [copiedSourceId, setCopiedSourceId] = useState<string | null>(null);
  const [confirmRestoreSourceId, setConfirmRestoreSourceId] = useState<string | null>(null);
  const [isDraggingFiles, setIsDraggingFiles] = useState(false);

  const [wbWindowDraft, setWbWindowDraft] = useState<string>(() =>
    String(loadStoredInt(WORKBENCH_MEMORY_WINDOW_KEY, DEFAULT_WB_WINDOW, 1, 50))
  );
  const [wbChunkDraft, setWbChunkDraft] = useState<string>(() =>
    String(loadStoredInt(WORKBENCH_CHUNK_SIZE_KEY, DEFAULT_WB_CHUNK, 1, 25))
  );

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const folderInputRef = useRef<HTMLInputElement | null>(null);
  const codeContainerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (folderInputRef.current) {
      folderInputRef.current.setAttribute('webkitdirectory', '');
      folderInputRef.current.setAttribute('directory', '');
    }
  }, []);

  useEffect(() => {
    try {
      localStorage.removeItem(LEGACY_WORKBENCH_MEMORY_WINDOW_KEY);
      localStorage.removeItem(LEGACY_WORKBENCH_CHUNK_SIZE_KEY);
    } catch {
      // ignore storage errors
    }
  }, []);

  useEffect(() => {
    let mounted = true;
    const refresh = async () => {
      try {
        const loaded = await loadWorkbenchDb();
        if (mounted) {
          setDb(loaded);
          setIsLoadingDb(false);
        }
      } catch {
        if (mounted) setIsLoadingDb(false);
      }
    };
    void refresh();
    const unsub = subscribeWorkbenchDbChange((updated) => {
      if (mounted) {
        setDb(updated);
        setIsLoadingDb(false);
      }
    });
    return () => {
      mounted = false;
      unsub();
    };
  }, [isActive]);

  const stats = useMemo(() => getWorkbenchDbStats(db), [db]);

  const efficiencyMetrics = useMemo(() => {
    const sources = db?.sources ?? [];
    const latestSources = sources.filter((s) => s.isLatest);
    const stenoBlocks = db?.stenoBlocks ?? [];

    const totalLines = latestSources.reduce((sum, s) => sum + (s.lineCount || 0), 0);
    const totalWords = latestSources.reduce((sum, s) => sum + countWordsInText(s.rawCode || ''), 0);
    const bookPages = Math.max(1, Math.round(totalWords / WORDS_PER_BOOK_PAGE));
    const rawTokens = Math.max(1, Math.round(totalWords * TOKENS_PER_WORD));

    const stenoWords = stenoBlocks.reduce(
      (sum, b) => sum + countWordsInText(`${b.title} ${b.summary}`),
      0
    );
    const stenoTokens = Math.max(1, Math.round(stenoWords * TOKENS_PER_WORD));

    const savedTokens = Math.max(0, rawTokens - stenoTokens);
    const savingsPercent =
      rawTokens > 0 && stenoBlocks.length > 0
        ? Math.min(99.9, Math.max(0, ((rawTokens - stenoTokens) / rawTokens) * 100))
        : 0;

    const latestCount = latestSources.length;
    const totalVersions = sources.length;
    const olderVersions = Math.max(0, totalVersions - latestCount);
    const totalSymbols = latestSources.reduce(
      (sum, s) => sum + (Array.isArray(s.symbols) ? s.symbols.length : 0),
      0
    );
    const stenoCount = stenoBlocks.length;
    const workLogCount = stenoBlocks.filter((b) => b.blockType === 'WORK_LOG').length;
    const srcBlockCount = Math.max(0, stenoCount - workLogCount);

    return {
      totalLines,
      totalWords,
      bookPages,
      rawTokens,
      stenoTokens,
      savedTokens,
      savingsPercent,
      latestCount,
      totalVersions,
      olderVersions,
      totalSymbols,
      stenoCount,
      workLogCount,
      srcBlockCount,
    };
  }, [db]);

  const handleWbWindowChange = (val: string) => {
    setWbWindowDraft(val);
    const parsed = Number.parseInt(val, 10);
    if (!Number.isNaN(parsed) && parsed >= 1 && parsed <= 50) {
      try {
        localStorage.setItem(WORKBENCH_MEMORY_WINDOW_KEY, String(parsed));
      } catch {
        // ignore
      }
    }
  };

  const handleWbWindowBlur = () => {
    const parsed = Number.parseInt(wbWindowDraft, 10);
    const clamped = Number.isNaN(parsed)
      ? DEFAULT_WB_WINDOW
      : Math.max(1, Math.min(50, parsed));
    setWbWindowDraft(String(clamped));
    try {
      localStorage.setItem(WORKBENCH_MEMORY_WINDOW_KEY, String(clamped));
    } catch {
      // ignore
    }
  };

  const handleWbChunkChange = (val: string) => {
    setWbChunkDraft(val);
    const parsed = Number.parseInt(val, 10);
    if (!Number.isNaN(parsed) && parsed >= 1 && parsed <= 25) {
      try {
        localStorage.setItem(WORKBENCH_CHUNK_SIZE_KEY, String(parsed));
      } catch {
        // ignore
      }
    }
  };

  const handleWbChunkBlur = () => {
    const parsed = Number.parseInt(wbChunkDraft, 10);
    const clamped = Number.isNaN(parsed)
      ? DEFAULT_WB_CHUNK
      : Math.max(1, Math.min(25, parsed));
    setWbChunkDraft(String(clamped));
    try {
      localStorage.setItem(WORKBENCH_CHUNK_SIZE_KEY, String(clamped));
    } catch {
      // ignore
    }
  };

  const handleResetWbCompressionDefaults = () => {
    setWbWindowDraft(String(DEFAULT_WB_WINDOW));
    setWbChunkDraft(String(DEFAULT_WB_CHUNK));
    try {
      localStorage.setItem(WORKBENCH_MEMORY_WINDOW_KEY, String(DEFAULT_WB_WINDOW));
      localStorage.setItem(WORKBENCH_CHUNK_SIZE_KEY, String(DEFAULT_WB_CHUNK));
    } catch {
      // ignore
    }
  };

  const filteredAndSortedBlocks = useMemo(() => {
    if (!db) return [];
    const q = searchQuery.trim().toLowerCase();
    const filtered = q
      ? db.stenoBlocks.filter((b) => {
          if (b.title.toLowerCase().includes(q)) return true;
          if (b.summary.toLowerCase().includes(q)) return true;
          if (`#${b.blockId}`.includes(q)) return true;
          return b.linkedSourceIds.some((id) => id.toLowerCase().includes(q));
        })
      : db.stenoBlocks;

    return [...filtered].sort((a, b) => b.blockId - a.blockId);
  }, [db, searchQuery]);

  const handleScanProject = async () => {
    if (isScanning) return;
    setIsScanning(true);
    setStatusMessage(null);
    try {
      const result = await scanProjectFromServer((p) => setProgress(p));
      setDb(result.db);
      setStatusMessage({
        ok: true,
        text: l(
          `Projekt eingelesen: ${result.addedFiles} neu, ${result.updatedFiles} aktualisiert (neue Version), ${result.unchangedFiles} unverändert.`,
          `Project scanned: ${result.addedFiles} new, ${result.updatedFiles} updated (new version), ${result.unchangedFiles} unchanged.`
        ),
      });
    } catch (err) {
      setStatusMessage({
        ok: false,
        text:
          err instanceof Error
            ? err.message
            : l('Projekt-Scan fehlgeschlagen.', 'Project scan failed.'),
      });
    } finally {
      setIsScanning(false);
      setProgress(null);
    }
  };

  const handleIngestFiles = async (files: FileList | File[] | null) => {
    if (!files || files.length === 0 || isScanning) return;
    setIsScanning(true);
    setStatusMessage(null);
    try {
      const result = await ingestUploadedFileList(files, (p) => setProgress(p));
      setDb(result.db);
      if (result.totalScanned === 0) {
        setStatusMessage({
          ok: false,
          text: l(
            'Keine passenden Quellcode-Dateien (.ts, .tsx, .cjs, .mjs, .json, .sh, .css, .html) gefunden.',
            'No matching source files (.ts, .tsx, .cjs, .mjs, .json, .sh, .css, .html) found.'
          ),
        });
      } else {
        setStatusMessage({
          ok: true,
          text: l(
            `Import abgeschlossen: ${result.addedFiles} neu, ${result.updatedFiles} aktualisiert, ${result.unchangedFiles} unverändert.`,
            `Import complete: ${result.addedFiles} new, ${result.updatedFiles} updated, ${result.unchangedFiles} unchanged.`
          ),
        });
      }
    } catch (err) {
      setStatusMessage({
        ok: false,
        text:
          err instanceof Error
            ? err.message
            : l('Import der Dateien fehlgeschlagen.', 'Failed to import files.'),
      });
    } finally {
      setIsScanning(false);
      setProgress(null);
    }
  };

  const handleExportWorkbenchDb = async () => {
    if (!db) return;
    try {
      const filename = `matrixel-workbench-db-${new Date().toISOString().slice(0, 10)}.json`;
      const result = await exportFileCrossPlatform(
        filename,
        JSON.stringify(db, null, 2),
        'application/json'
      );
      if (result.cancelled) return;
      setStatusMessage({
        ok: true,
        text: l(
          `Werkbank-Datenbank „${filename}“ wurde exportiert.`,
          `Workbench database "${filename}" exported.`
        ),
      });
    } catch {
      setStatusMessage({
        ok: false,
        text: l(
          'Werkbank-Datenbank konnte nicht exportiert werden.',
          'Failed to export workbench database.'
        ),
      });
    }
  };

  const handleCopySourceCode = async (source: WorkbenchSourceRecord) => {
    try {
      await navigator.clipboard.writeText(source.rawCode);
      setCopiedSourceId(source.sourceId);
      window.setTimeout(() => {
        setCopiedSourceId((prev) => (prev === source.sourceId ? null : prev));
      }, 1800);
    } catch {
      // Ignore clipboard failures
    }
  };

  const handleRestoreVersion = async (source: WorkbenchSourceRecord) => {
    if (!db || isRestoring) return;
    setIsRestoring(true);
    setStatusMessage(null);
    try {
      const res = await restoreSourceVersionToProject(db, source.sourceId);
      if (!res.ok) {
        setStatusMessage({
          ok: false,
          text:
            res.error ||
            l('Wiederherstellung fehlgeschlagen.', 'Failed to restore version.'),
        });
        return;
      }
      setDb(res.db);
      setConfirmRestoreSourceId(null);
      setStatusMessage({
        ok: true,
        text: l(
          `Zeitmaschine: Version ${source.sourceId} (v${source.version}) von „${source.filePath}“ wurde als aktuell (isLatest) gesetzt, mit Backup ins Projekt zurückgeschrieben und als Stenoblock #${res.createdBlockId ?? ''} protokolliert.`,
          `Time-Machine: Restored ${source.sourceId} (v${source.version}) of "${source.filePath}" as latest (isLatest), wrote back to project with backup, and logged as Steno Block #${res.createdBlockId ?? ''}.`
        ),
      });
    } finally {
      setIsRestoring(false);
    }
  };

  const scrollToCodeLine = (lineNumber: number) => {
    setOpenViewer((prev) => (prev ? { ...prev, highlightLine: lineNumber } : prev));
    window.requestAnimationFrame(() => {
      const container = codeContainerRef.current;
      if (!container) return;
      const targetRow = container.querySelector<HTMLElement>(
        `[data-code-line="${lineNumber}"]`
      );
      if (targetRow) {
        targetRow.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    });
  };

  const renderSourceViewer = (block: WorkbenchStenoBlock, source: WorkbenchSourceRecord) => {
    const codeLines = source.rawCode.split(/\r?\n/);
    const isConfirmingRestore = confirmRestoreSourceId === source.sourceId;

    return (
      <div className="mt-3 rounded-2xl border border-[var(--lumina-accent)]/35 bg-[#121316] text-[#E6E8EC] overflow-hidden shadow-inner">
        {/* Viewer Header */}
        <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 bg-[#1B1D22] border-b border-white/10">
          <div className="flex flex-wrap items-center gap-2 min-w-0">
            <FileCode2 className="w-4 h-4 text-[var(--lumina-accent)] shrink-0" />
            <span className="font-mono text-xs font-semibold text-white truncate">
              {source.sourceId}
            </span>
            <span className="font-mono text-xs text-white/80 truncate">
              {source.filePath}
            </span>
            <span
              className={`rounded-md px-1.5 py-0.5 text-[10px] font-semibold ${
                source.isLatest
                  ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/35'
                  : 'bg-amber-500/20 text-amber-300 border border-amber-500/35'
              }`}
            >
              v{source.version} • {source.isLatest ? l('Aktuell', 'Latest') : l('Backup', 'Backup')}
            </span>
            <span className="text-[11px] font-mono tabular-nums text-white/55">
              {source.lineCount.toLocaleString(locale)} {l('Zeilen', 'lines')}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => void handleCopySourceCode(source)}
              className="min-h-[30px] inline-flex items-center gap-1 rounded-lg border border-white/15 bg-white/6 hover:bg-white/12 px-2.5 py-1 text-[11px] font-medium text-white/90 transition-colors"
            >
              {copiedSourceId === source.sourceId ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-400" />
                  <span>{l('Kopiert', 'Copied')}</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" />
                  <span>{l('Kopieren', 'Copy')}</span>
                </>
              )}
            </button>

            {isConfirmingRestore ? (
              <div className="inline-flex items-center gap-1 rounded-lg border border-amber-400/40 bg-amber-500/15 px-2 py-0.5">
                <span className="text-[11px] text-amber-200">
                  {l('Ins Projekt schreiben?', 'Write to project?')}
                </span>
                <button
                  type="button"
                  disabled={isRestoring}
                  onClick={() => void handleRestoreVersion(source)}
                  className="rounded bg-amber-500 hover:bg-amber-400 text-[#111] px-2 py-0.5 text-[11px] font-semibold disabled:opacity-50"
                >
                  {isRestoring ? l('Schreibe…', 'Writing…') : l('Ja', 'Yes')}
                </button>
                <button
                  type="button"
                  disabled={isRestoring}
                  onClick={() => setConfirmRestoreSourceId(null)}
                  className="rounded bg-white/10 hover:bg-white/20 text-white px-1.5 py-0.5 text-[11px]"
                >
                  {l('Nein', 'No')}
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmRestoreSourceId(source.sourceId)}
                className="min-h-[30px] inline-flex items-center gap-1 rounded-lg border border-amber-400/35 bg-amber-500/15 hover:bg-amber-500/25 px-2.5 py-1 text-[11px] font-medium text-amber-200 transition-colors"
                title={l(
                  'Schreibt diese archivierte Version mit automatischem Backup zurück ins Projektverzeichnis',
                  'Writes this archived version back to the project directory with automatic backup'
                )}
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>
                  {l(
                    `⏪ Diese Version (v${source.version}) wiederherstellen`,
                    `⏪ Restore this version (v${source.version})`
                  )}
                </span>
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                setConfirmRestoreSourceId(null);
                setOpenViewer(null);
              }}
              className="min-h-[30px] min-w-[30px] inline-flex items-center justify-center rounded-lg hover:bg-white/12 text-white/70 hover:text-white"
              aria-label={l('Code-Ansicht schließen', 'Close code viewer')}
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Symbol Quick-Jump Strip */}
        {source.symbols.length > 0 && (
          <div className="flex items-center gap-1.5 px-3.5 py-2 bg-[#16181D] border-b border-white/8 overflow-x-auto">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-white/45 shrink-0 mr-1">
              {l('Symbole:', 'Symbols:')}
            </span>
            {source.symbols.slice(0, 20).map((sym, idx) => (
              <button
                key={`${sym.name}-${sym.line}-${idx}`}
                type="button"
                onClick={() => scrollToCodeLine(sym.line)}
                className="shrink-0 rounded-md border border-white/10 bg-white/5 hover:bg-white/12 px-2 py-0.5 font-mono text-[10px] text-white/85 transition-colors"
              >
                {sym.name}{' '}
                <span className="text-[var(--lumina-accent)]">[Z.{sym.line}]</span>
              </button>
            ))}
          </div>
        )}

        {/* Line-Numbered Monospace Code Body */}
        <div
          ref={openViewer?.blockId === block.blockId ? codeContainerRef : undefined}
          className="max-h-[420px] overflow-auto font-mono text-[11.5px] leading-5"
        >
          <table className="w-full border-collapse">
            <tbody>
              {codeLines.map((lineText, idx) => {
                const lineNum = idx + 1;
                const isHighlighted = openViewer?.highlightLine === lineNum;
                return (
                  <tr
                    key={lineNum}
                    data-code-line={lineNum}
                    className={
                      isHighlighted
                        ? 'bg-[var(--lumina-accent)]/25'
                        : 'hover:bg-white/4'
                    }
                  >
                    <td className="select-none text-right pr-3 pl-3 py-0 text-white/35 border-r border-white/8 align-top w-12 tabular-nums">
                      {lineNum}
                    </td>
                    <td className="pl-3 pr-4 py-0 whitespace-pre text-[#E6E8EC]">
                      {lineText || ' '}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    );
  };

  const formatCompactTokens = (tokens: number) =>
    tokens >= 1000
      ? `${(tokens / 1000).toLocaleString(locale, {
          minimumFractionDigits: 1,
          maximumFractionDigits: 1,
        })}k`
      : tokens.toLocaleString(locale);

  return (
    <div
      className={`space-y-4 transition-colors ${
        isDraggingFiles ? 'ring-2 ring-[var(--lumina-accent)] rounded-2xl p-1' : ''
      }`}
      onDragOver={(e) => {
        e.preventDefault();
        setIsDraggingFiles(true);
      }}
      onDragLeave={() => setIsDraggingFiles(false)}
      onDrop={(e) => {
        e.preventDefault();
        setIsDraggingFiles(false);
        if (e.dataTransfer?.files?.length) {
          void handleIngestFiles(e.dataTransfer.files);
        }
      }}
    >
      {/* Hidden File & Folder Inputs */}
      <input
        ref={fileInputRef}
        type="file"
        multiple
        accept=".ts,.tsx,.cjs,.mjs,.json,.sh,.css,.html,.zip"
        className="hidden"
        onChange={(e) => {
          void handleIngestFiles(e.target.files);
          e.target.value = '';
        }}
      />
      <input
        ref={folderInputRef}
        type="file"
        multiple
        className="hidden"
        onChange={(e) => {
          void handleIngestFiles(e.target.files);
          e.target.value = '';
        }}
      />

      {/* Action Bar & Symmetric Workbench Overview Card */}
      <div className="rounded-2xl border border-[var(--lumina-accent)]/30 bg-[#F8F9FA] dark:bg-[#131314] p-4 space-y-3.5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-xl bg-[var(--lumina-accent-soft)]/75 flex items-center justify-center shrink-0 mt-0.5">
              <Wrench className="w-4 h-4 text-[var(--lumina-accent-text)]" />
            </div>
            <div className="min-w-0 space-y-0.5">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-sm font-semibold text-[#1F1F1F] dark:text-[#E3E3E3]">
                  {tWb.headerTitle}
                </h3>
                <span className="rounded-md border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 dark:text-emerald-300">
                  {stats.storageBackend === 'disk+idb' ? tWb.vaultDiskIdb : tWb.idbActive}
                </span>
              </div>
              <p className="text-xs leading-relaxed text-[#5F6368] dark:text-[#9AA0A6]">
                {tWb.headerDesc}
              </p>
            </div>
          </div>
        </div>

        {/* Action Buttons */}
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={isScanning}
            onClick={() => void handleScanProject()}
            className="min-h-[40px] inline-flex items-center gap-2 rounded-xl bg-[var(--lumina-accent)] text-[var(--lumina-accent-fg)] px-3.5 py-2 text-xs font-semibold hover:opacity-90 transition-opacity disabled:opacity-50"
          >
            {isScanning ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
            ) : (
              <Download className="w-3.5 h-3.5 shrink-0" />
            )}
            <span>{isScanning ? tWb.scanningBtn : tWb.scanBtn}</span>
          </button>

          <button
            type="button"
            disabled={isScanning}
            onClick={() => fileInputRef.current?.click()}
            className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl border border-black/12 dark:border-white/12 bg-white dark:bg-[#1E1F20] px-3 py-2 text-xs font-medium text-[#1F1F1F] dark:text-[#E3E3E3] hover:border-[var(--lumina-accent)] transition-colors disabled:opacity-50"
            title={tWb.dropFilesBtn}
          >
            <Upload className="w-3.5 h-3.5 shrink-0" />
            <span>{tWb.dropFilesBtn}</span>
          </button>

          <button
            type="button"
            disabled={isScanning}
            onClick={() => folderInputRef.current?.click()}
            className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl border border-black/12 dark:border-white/12 bg-white dark:bg-[#1E1F20] px-3 py-2 text-xs font-medium text-[#1F1F1F] dark:text-[#E3E3E3] hover:border-[var(--lumina-accent)] transition-colors disabled:opacity-50"
            title={tWb.pickFolderBtn}
          >
            <FolderOpen className="w-3.5 h-3.5 shrink-0" />
            <span>{tWb.pickFolderBtn}</span>
          </button>

          <button
            type="button"
            disabled={!db || !stats.isPopulated}
            onClick={() => void handleExportWorkbenchDb()}
            className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl border border-black/12 dark:border-white/12 bg-white dark:bg-[#1E1F20] px-3 py-2 text-xs font-medium text-[#1F1F1F] dark:text-[#E3E3E3] hover:border-[var(--lumina-accent)] transition-colors disabled:opacity-40 ml-auto"
          >
            <Database className="w-3.5 h-3.5 shrink-0" />
            <span>{tWb.exportDbBtn}</span>
          </button>
        </div>

        {/* Live Progress Indicator */}
        {progress && (
          <div className="flex items-center gap-2.5 rounded-xl border border-[var(--lumina-accent)]/30 bg-[var(--lumina-accent-soft)]/30 px-3 py-2 text-xs text-[#1F1F1F] dark:text-[#E3E3E3]">
            <Loader2 className="w-3.5 h-3.5 animate-spin text-[var(--lumina-accent-text)] shrink-0" />
            <span className="truncate">
              {progress.phase === 'scanning'
                ? l('Durchsuche Projektverzeichnis…', 'Scanning project directory…')
                : progress.phase === 'saving'
                  ? l('Speichere Werkbank-Datenbank…', 'Saving workbench database…')
                  : l(
                      `Indiziere (${progress.processed}/${progress.total}): ${progress.currentFile ?? ''}`,
                      `Indexing (${progress.processed}/${progress.total}): ${progress.currentFile ?? ''}`
                    )}
            </span>
          </div>
        )}

        {/* Status Feedback Banner */}
        {statusMessage && (
          <div
            className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2 text-xs ${
              statusMessage.ok
                ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-800 dark:text-emerald-200'
                : 'border-red-500/30 bg-red-500/10 text-red-700 dark:text-red-300'
            }`}
          >
            <div className="flex items-center gap-2 min-w-0">
              {statusMessage.ok ? (
                <Check className="w-3.5 h-3.5 shrink-0" />
              ) : (
                <AlertCircle className="w-3.5 h-3.5 shrink-0" />
              )}
              <span className="leading-snug">{statusMessage.text}</span>
            </div>
            <button
              type="button"
              onClick={() => setStatusMessage(null)}
              className="p-1 rounded-lg hover:bg-black/5 dark:hover:bg-white/10 shrink-0"
              aria-label={l('Hinweis schließen', 'Dismiss notice')}
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* 1. Symmetric Top 2-Column Input Controls (Sliding-Window & Chunk Size) */}
        <div className="space-y-2 pt-1">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="block space-y-1">
              <span className="text-[11px] font-medium text-[#5F6368] dark:text-[#9AA0A6]">
                {tWb.slidingWindowLabel}
              </span>
              <input
                type="number"
                min={1}
                max={50}
                value={wbWindowDraft}
                onChange={(e) => handleWbWindowChange(e.target.value)}
                onBlur={handleWbWindowBlur}
                className="w-full min-h-[38px] rounded-xl border border-black/10 dark:border-white/10 bg-white dark:bg-[#1E1F20] px-3 py-1.5 text-xs font-mono tabular-nums text-[#1F1F1F] dark:text-[#E3E3E3] focus:outline-none focus:border-[var(--lumina-accent)]"
              />
            </label>

            <label className="block space-y-1">
              <span className="text-[11px] font-medium text-[#5F6368] dark:text-[#9AA0A6]">
                {tWb.chunkSizeLabel}
              </span>
              <input
                type="number"
                min={1}
                max={25}
                value={wbChunkDraft}
                onChange={(e) => handleWbChunkChange(e.target.value)}
                onBlur={handleWbChunkBlur}
                className="w-full min-h-[38px] rounded-xl border border-black/10 dark:border-white/10 bg-white dark:bg-[#1E1F20] px-3 py-1.5 text-xs font-mono tabular-nums text-[#1F1F1F] dark:text-[#E3E3E3] focus:outline-none focus:border-[var(--lumina-accent)]"
              />
            </label>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[11px] text-[#5F6368] dark:text-[#9AA0A6]">
              {tWb.recommendation}
            </span>
            {(wbWindowDraft !== String(DEFAULT_WB_WINDOW) ||
              wbChunkDraft !== String(DEFAULT_WB_CHUNK)) && (
              <button
                type="button"
                onClick={handleResetWbCompressionDefaults}
                className="inline-flex items-center gap-1 rounded-lg border border-black/10 dark:border-white/10 bg-white dark:bg-[#1E1F20] px-2.5 py-1 text-[11px] font-medium text-[var(--lumina-accent-text)] hover:border-[var(--lumina-accent)] transition-colors"
              >
                <RotateCcw className="w-3 h-3" />
                <span>{tWb.defaultBtn}</span>
              </button>
            )}
          </div>
        </div>

        {/* 2. 5 Key Metric Cards */}
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 pt-0.5">
          <div className="rounded-xl bg-white dark:bg-[#1E1F20] border border-black/8 dark:border-white/8 px-3 py-2">
            <div className="text-[11px] text-[#5F6368] dark:text-[#9AA0A6]">
              {tWb.stenoBlocks}
            </div>
            <div className="text-xs sm:text-sm font-semibold tabular-nums">
              {stats.blockCount.toLocaleString(locale)}
            </div>
          </div>

          <div className="rounded-xl bg-white dark:bg-[#1E1F20] border border-black/8 dark:border-white/8 px-3 py-2">
            <div className="text-[11px] text-[#5F6368] dark:text-[#9AA0A6]">
              {tWb.indexedFiles}
            </div>
            <div className="text-xs sm:text-sm font-semibold tabular-nums">
              {stats.fileCount.toLocaleString(locale)}
            </div>
          </div>

          <div className="rounded-xl bg-white dark:bg-[#1E1F20] border border-black/8 dark:border-white/8 px-3 py-2">
            <div className="text-[11px] text-[#5F6368] dark:text-[#9AA0A6]">
              {tWb.codeVersions}
            </div>
            <div className="text-xs sm:text-sm font-semibold tabular-nums">
              {stats.versionCount.toLocaleString(locale)}
            </div>
          </div>

          <div className="rounded-xl bg-white dark:bg-[#1E1F20] border border-black/8 dark:border-white/8 px-3 py-2">
            <div className="text-[11px] text-[#5F6368] dark:text-[#9AA0A6]">
              {tWb.symbolsFunc}
            </div>
            <div className="text-xs sm:text-sm font-semibold tabular-nums">
              {stats.symbolCount.toLocaleString(locale)}
            </div>
          </div>

          <div className="rounded-xl bg-white dark:bg-[#1E1F20] border border-black/8 dark:border-white/8 px-3 py-2 col-span-2 sm:col-span-1">
            <div className="text-[11px] text-[#5F6368] dark:text-[#9AA0A6]">
              {tWb.linesOfCode}
            </div>
            <div className="text-xs sm:text-sm font-semibold tabular-nums">
              {stats.totalLines.toLocaleString(locale)}
            </div>
          </div>
        </div>

        {/* 3. Symmetric Statistics & Efficiency Balance Box with Green Visual Progress Bar */}
        <div className="rounded-xl border border-black/10 dark:border-white/10 bg-white dark:bg-[#1E1F20] p-3.5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-semibold text-[#1F1F1F] dark:text-[#E3E3E3]">
              {tWb.statsTitle}
            </span>
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/12 border border-emerald-500/30 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300 tabular-nums">
              -{efficiencyMetrics.savingsPercent.toFixed(1).replace('.', ',')} %{' '}
              {tWb.tokensPerCall}
            </span>
          </div>

          {/* Green Efficiency Progress Bar Box (Identical to Conversation Memory) */}
          <div className="rounded-xl bg-[#F8F9FA] dark:bg-[#131314] border border-black/6 dark:border-white/6 px-3 py-2.5 space-y-1.5">
            <div className="flex items-center justify-between gap-2 text-[11px]">
              <span className="font-medium text-[#1F1F1F] dark:text-[#E3E3E3]">
                {tWb.efficiencyTitle}
              </span>
              <span className="font-semibold text-emerald-600 dark:text-emerald-400 tabular-nums">
                -{efficiencyMetrics.savingsPercent.toFixed(1).replace('.', ',')} %
              </span>
            </div>
            <div className="w-full h-2.5 rounded-full bg-black/8 dark:bg-white/10 overflow-hidden">
              <div
                className="h-full rounded-full bg-emerald-500 transition-all duration-300"
                style={{
                  width: `${Math.min(100, Math.max(4, efficiencyMetrics.savingsPercent))}%`,
                }}
              />
            </div>
            <div className="text-[11px] text-[#5F6368] dark:text-[#9AA0A6] tabular-nums">
              {`~${formatCompactTokens(efficiencyMetrics.stenoTokens)} Steno-Tokens / ~${formatCompactTokens(efficiencyMetrics.rawTokens)} Raw • -~${formatCompactTokens(efficiencyMetrics.savedTokens)} ${tWb.tokensPerCall}`}
            </div>
          </div>

          {/* 3 Symmetric Sub-Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <div className="rounded-xl bg-[#F8F9FA] dark:bg-[#131314] border border-black/6 dark:border-white/6 px-3 py-2.5 space-y-0.5">
              <div className="text-[11px] text-[#5F6368] dark:text-[#9AA0A6]">
                {tWb.codeVolumeTitle}
              </div>
              <div className="text-xs sm:text-sm font-semibold text-[#1F1F1F] dark:text-[#E3E3E3] tabular-nums">
                {efficiencyMetrics.totalLines.toLocaleString(locale)} {tWb.lines} • ≈{' '}
                {efficiencyMetrics.bookPages.toLocaleString(locale)} {tWb.bookPages}
              </div>
              <div className="text-[10.5px] text-[#5F6368] dark:text-[#9AA0A6] tabular-nums">
                {efficiencyMetrics.totalWords.toLocaleString(locale)} {tWb.wordsRawVolume} ~
                {efficiencyMetrics.rawTokens.toLocaleString(locale)} Tokens
              </div>
            </div>

            <div className="rounded-xl bg-[#F8F9FA] dark:bg-[#131314] border border-black/6 dark:border-white/6 px-3 py-2.5 space-y-0.5">
              <div className="text-[11px] text-[#5F6368] dark:text-[#9AA0A6]">
                {tWb.archiveTitle}
              </div>
              <div className="text-xs sm:text-sm font-semibold text-[#1F1F1F] dark:text-[#E3E3E3] tabular-nums">
                {efficiencyMetrics.latestCount.toLocaleString(locale)} {tWb.activeFiles} (
                {efficiencyMetrics.totalVersions.toLocaleString(locale)} {tWb.versions})
              </div>
              <div className="text-[10.5px] text-[#5F6368] dark:text-[#9AA0A6] tabular-nums">
                {efficiencyMetrics.olderVersions.toLocaleString(locale)} {tWb.olderVersionsVault}
              </div>
            </div>

            <div className="rounded-xl bg-[#F8F9FA] dark:bg-[#131314] border border-black/6 dark:border-white/6 px-3 py-2.5 space-y-0.5">
              <div className="text-[11px] text-[#5F6368] dark:text-[#9AA0A6]">
                {tWb.symbolIndexTitle}
              </div>
              <div className="text-xs sm:text-sm font-semibold text-[#1F1F1F] dark:text-[#E3E3E3] tabular-nums">
                {efficiencyMetrics.totalSymbols.toLocaleString(locale)} {tWb.indexedSymbols}
              </div>
              <div className="text-[10.5px] text-[#5F6368] dark:text-[#9AA0A6] tabular-nums">
                {efficiencyMetrics.stenoCount.toLocaleString(locale)} {tWb.stenoBlocks} (
                {efficiencyMetrics.srcBlockCount} SRC • {efficiencyMetrics.workLogCount} WORK_LOG)
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Full-Width Search Input (Always Sorted Newest First) */}
      <div className="relative w-full">
        <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-[#5F6368] dark:text-[#9AA0A6]" />
        <input
          type="text"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder={tWb.searchPlaceholder}
          className="w-full min-h-[38px] rounded-xl border border-black/12 dark:border-white/12 bg-white dark:bg-[#1E1F20] pl-8 pr-3 text-xs text-[#1F1F1F] dark:text-[#E3E3E3] focus:outline-none focus:border-[var(--lumina-accent)]"
        />
      </div>

      {/* Steno Blocks List */}
      {isLoadingDb ? (
        <div className="flex items-center justify-center gap-2 py-12 text-xs text-[#5F6368] dark:text-[#9AA0A6]">
          <Loader2 className="w-4 h-4 animate-spin" />
          <span>{l('Lade Werkbank-Datenbank…', 'Loading workbench database…')}</span>
        </div>
      ) : filteredAndSortedBlocks.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-black/15 dark:border-white/15 bg-[#F8F9FA]/60 dark:bg-[#131314]/60 px-6 py-10 text-center space-y-2.5">
          <Code2 className="w-8 h-8 mx-auto text-[var(--lumina-accent-text)] opacity-75" />
          <div className="text-sm font-semibold text-[#1F1F1F] dark:text-[#E3E3E3]">
            {stats.isPopulated
              ? l('Keine passenden Stenoblöcke gefunden', 'No matching steno blocks found')
              : l('Werkbank-Gedächtnis ist noch leer', 'Workbench memory is still empty')}
          </div>
          <p className="text-xs text-[#5F6368] dark:text-[#9AA0A6] max-w-md mx-auto leading-relaxed">
            {stats.isPopulated
              ? l(
                  'Passe den Suchbegriff an, um alle erfassten Quellcode-Blöcke wieder anzuzeigen.',
                  'Adjust your search filter to see all indexed source blocks.'
                )
              : l(
                  'Klicke oben auf „📥 Quellcode aus Projekt einlesen / aktualisieren“ oder ziehe Dateien / einen Projekt-Ordner / ein ZIP direkt hierher, um sofort einen vollständigen Stenogramm- & Source-Code-Index aufzubauen.',
                  'Click "📥 Scan / Update Project Source Code" above or drop files, a folder, or a ZIP archive here to build your versioned stenogram & source index.'
                )}
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {filteredAndSortedBlocks.map((block) => {
            const linkedRecords: WorkbenchSourceRecord[] = [];
            const seenRecordIds = new Set<string>();
            const primaryFilePaths = new Set<string>();

            for (const sid of block.linkedSourceIds) {
              const rec = db ? getSourceById(db, sid) : undefined;
              if (rec && !seenRecordIds.has(rec.sourceId)) {
                seenRecordIds.add(rec.sourceId);
                linkedRecords.push(rec);
                primaryFilePaths.add(rec.filePath);
              }
            }

            // Collect sibling archived versions of the same file(s) for instant version navigation
            const siblingVersions: WorkbenchSourceRecord[] = [];
            if (db) {
              for (const fp of primaryFilePaths) {
                for (const v of getVersionsForPath(db, fp)) {
                  if (!seenRecordIds.has(v.sourceId)) {
                    seenRecordIds.add(v.sourceId);
                    siblingVersions.push(v);
                  }
                }
              }
            }

            const activeViewerSource =
              openViewer && openViewer.blockId === block.blockId && db
                ? getSourceById(db, openViewer.sourceId)
                : undefined;

            return (
              <div
                key={block.blockId}
                className="rounded-2xl border border-black/10 dark:border-white/10 bg-[#F8F9FA] dark:bg-[#131314] p-4 space-y-2.5"
              >
                {/* Block Header */}
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2 min-w-0">
                    <span className="rounded-lg bg-black/6 dark:bg-white/10 px-2 py-0.5 font-mono text-[11px] font-bold text-[#1F1F1F] dark:text-[#E3E3E3] tabular-nums">
                      #{block.blockId}
                    </span>
                    <span className="font-mono text-xs sm:text-sm font-semibold text-[#1F1F1F] dark:text-[#E3E3E3] truncate">
                      {block.title}
                    </span>
                    <span
                      className={`rounded-md px-2 py-0.5 text-[10px] font-semibold tracking-wide ${
                        block.blockType === 'WORK_LOG'
                          ? 'border border-amber-500/35 bg-amber-500/12 text-amber-800 dark:text-amber-300'
                          : 'border border-[var(--lumina-accent)]/30 bg-[var(--lumina-accent-soft)]/50 text-[var(--lumina-accent-text)]'
                      }`}
                    >
                      {block.blockType}
                    </span>
                  </div>
                  <span className="inline-flex items-center gap-1 text-[11px] text-[#5F6368] dark:text-[#9AA0A6] tabular-nums">
                    <Clock className="w-3 h-3" />
                    {new Date(block.createdAt).toLocaleString(locale, {
                      dateStyle: 'short',
                      timeStyle: 'short',
                    })}
                  </span>
                </div>

                {/* Stenogram Summary */}
                <div className="rounded-xl bg-white dark:bg-[#1E1F20] border border-black/8 dark:border-white/8 px-3.5 py-2.5 text-xs text-[#2E3136] dark:text-[#D5D7DA] space-y-1">
                  {block.summary
                    .split(/\r?\n/)
                    .map((ln, idx) => renderHighlightedSummaryLine(ln, idx))}
                </div>

                {/* Clickable Source-Index Badges + Sibling Version Backups */}
                {(linkedRecords.length > 0 || siblingVersions.length > 0) && (
                  <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                    {linkedRecords.map((src) => {
                      const isSelected =
                        openViewer?.blockId === block.blockId &&
                        openViewer?.sourceId === src.sourceId;
                      return (
                        <button
                          key={src.sourceId}
                          type="button"
                          onClick={() => {
                            setConfirmRestoreSourceId(null);
                            setOpenViewer(
                              isSelected
                                ? null
                                : { blockId: block.blockId, sourceId: src.sourceId }
                            );
                          }}
                          className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-mono transition-colors ${
                            isSelected
                              ? 'border-[var(--lumina-accent)] bg-[var(--lumina-accent)] text-[var(--lumina-accent-fg)] shadow-xs'
                              : 'border-black/12 dark:border-white/14 bg-white dark:bg-[#1E1F20] text-[#1F1F1F] dark:text-[#E3E3E3] hover:border-[var(--lumina-accent)]'
                          }`}
                        >
                          <span>
                            📄 {src.sourceId}: {src.filePath} [v{src.version} •{' '}
                            {src.isLatest ? l('Aktuell', 'Latest') : l('Backup', 'Backup')}]
                          </span>
                        </button>
                      );
                    })}

                    {siblingVersions.map((ver) => {
                      const isSelected =
                        openViewer?.blockId === block.blockId &&
                        openViewer?.sourceId === ver.sourceId;
                      return (
                        <button
                          key={ver.sourceId}
                          type="button"
                          onClick={() => {
                            setConfirmRestoreSourceId(null);
                            setOpenViewer(
                              isSelected
                                ? null
                                : { blockId: block.blockId, sourceId: ver.sourceId }
                            );
                          }}
                          className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-mono transition-colors ${
                            isSelected
                              ? 'border-amber-500 bg-amber-500 text-[#111]'
                              : 'border-amber-500/30 bg-amber-500/8 text-amber-800 dark:text-amber-300 hover:bg-amber-500/18'
                          }`}
                          title={l(
                            `Archivierte Version ${ver.sourceId} öffnen`,
                            `Open archived version ${ver.sourceId}`
                          )}
                        >
                          <History className="w-3 h-3 shrink-0" />
                          <span>
                            🕒 v{ver.version} ({ver.isLatest ? l('Aktuell', 'Latest') : l('Backup', 'Backup')})
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}

                {/* Expanded Inline Code Viewer */}
                {activeViewerSource && renderSourceViewer(block, activeViewerSource)}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};