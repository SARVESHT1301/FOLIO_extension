import React, { useMemo, useState } from "react";
import {
  Calendar,
  Check,
  ClipboardCopy,
  Clock,
  Download,
  ExternalLink,
  FileText,
  Filter,
  Image as ImageIcon,
  ListPlus,
  Plus,
  Search,
  Sparkles,
  Tag,
  Trash2,
  Type,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { api } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTrigger } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";

function formatDateTimeStamp(d = new Date()) {
  const pad = (n) => String(n).padStart(2, "0");
  const year = d.getFullYear();
  const month = pad(d.getMonth() + 1);
  const day = pad(d.getDate());
  const hours = pad(d.getHours());
  const minutes = pad(d.getMinutes());
  const seconds = pad(d.getSeconds());
  return `${year}-${month}-${day}_${hours}-${minutes}-${seconds}`;
}

function getQuickDueTime(type) {
  const now = new Date();
  if (type === "none") return null;

  if (type === "1h") {
    return new Date(now.getTime() + 60 * 60 * 1000).toISOString();
  }

  if (type === "tonight") {
    const d = new Date(now);
    d.setHours(19, 0, 0, 0);
    if (d <= now) {
      d.setDate(d.getDate() + 1);
    }
    return d.toISOString();
  }

  if (type === "tomorrow_9am") {
    const d = new Date(now);
    d.setDate(d.getDate() + 1);
    d.setHours(9, 0, 0, 0);
    return d.toISOString();
  }

  return null;
}

function isoToDatetimeLocal(isoStr) {
  if (!isoStr) return "";
  const d = new Date(isoStr);
  if (isNaN(d.getTime())) return "";
  const pad = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function ClipboardVault({
  items = [],
  onDeleteItem,
  onClearAll,
  onConvertToTask,
  onUpdateItem,
}) {
  const [kindFilter, setKindFilter] = useState("all");
  const [tagFilter, setTagFilter] = useState("all");
  const [search, setSearch] = useState("");
  const [downloading, setDownloading] = useState(false);
  const [downloadModalOpen, setDownloadModalOpen] = useState(false);

  // Download choices
  const [targetScope, setTargetScope] = useState("all"); // 'all', 'texts', 'images'
  const [textFormatChoice, setTextFormatChoice] = useState("txt"); // 'txt', 'zip'
  const [stripUrls, setStripUrls] = useState(false);

  // Convert to Task dialog state
  const [convertItem, setConvertItem] = useState(null);
  const [convertTitle, setConvertTitle] = useState("");
  const [convertDueAt, setConvertDueAt] = useState(null);
  const [converting, setConverting] = useState(false);

  // Adding tag inline state
  const [tagInputItemId, setTagInputItemId] = useState(null);
  const [tagInputValue, setTagInputValue] = useState("");

  const counts = useMemo(() => {
    let text = 0;
    let image = 0;
    items.forEach((it) => {
      if (it.kind === "image") image++;
      else text++;
    });
    return { all: items.length, text, image };
  }, [items]);

  // Extract all unique tags across all items
  const allTags = useMemo(() => {
    const set = new Set();
    items.forEach((it) => {
      if (Array.isArray(it.tags)) {
        it.tags.forEach((t) => {
          if (t && typeof t === "string") set.add(t.toLowerCase());
        });
      }
    });
    return Array.from(set).sort();
  }, [items]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((it) => {
      if (kindFilter !== "all" && it.kind !== kindFilter) return false;
      if (tagFilter !== "all") {
        const itemTags = Array.isArray(it.tags) ? it.tags.map((t) => t.toLowerCase()) : [];
        if (!itemTags.includes(tagFilter.toLowerCase())) return false;
      }
      if (q) {
        const hay = `${it.kind === "text" ? it.content : ""} ${it.sourceTitle || ""} ${it.sourceUrl || ""} ${Array.isArray(it.tags) ? it.tags.join(" ") : ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [items, kindFilter, tagFilter, search]);

  async function executeDownload({ scope = targetScope, format = textFormatChoice } = {}) {
    if (!items.length) return;
    setDownloading(true);
    try {
      let typeParam = "all";
      let formatParam = "zip";

      if (scope === "texts") {
        typeParam = "text";
        formatParam = format === "txt" ? "txt" : "zip";
      } else if (scope === "images") {
        typeParam = "image";
        formatParam = "zip";
      }

      const { blob, filename } = await api.downloadClipboard({
        type: typeParam,
        format: formatParam,
        q: search.trim(),
        stripUrls,
      });

      const url = URL.createObjectURL(blob);
      const timeTag = formatDateTimeStamp();
      const a = document.createElement("a");
      a.href = url;
      a.download = filename || `folio_${scope}_${timeTag}.${formatParam}`;
      a.click();
      URL.revokeObjectURL(url);
      toast.success(`Downloaded ${a.download}`);
      setDownloadModalOpen(false);
    } catch (err) {
      toast.error(err.message || "Failed to download clipboard files");
    } finally {
      setDownloading(false);
    }
  }

  function handleDownloadSingleText(item) {
    const timeTag = formatDateTimeStamp(item.createdAt ? new Date(item.createdAt) : new Date());
    const header = `[${item.createdAt}]${item.sourceTitle ? ` ${item.sourceTitle}` : ""}${item.sourceUrl ? ` (${item.sourceUrl})` : ""}`;
    const fullText = `${header}\n\n${item.content}\n`;
    const blob = new Blob([fullText], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `folio_text_${timeTag}.txt`;
    a.click();
    URL.revokeObjectURL(url);
    toast.success(`Downloaded folio_text_${timeTag}.txt`);
  }

  function handleDownloadSingleImage(item) {
    const timeTag = formatDateTimeStamp(item.createdAt ? new Date(item.createdAt) : new Date());
    const a = document.createElement("a");
    a.href = item.content;
    const ext = item.mimeType?.split("/")[1]?.replace("jpeg", "jpg") || "png";
    a.download = `folio_image_${timeTag}.${ext}`;
    a.click();
    toast.success(`Downloaded folio_image_${timeTag}.${ext}`);
  }

  function openConvertToTask(item) {
    setConvertItem(item);
    setConvertTitle(item.content.trim());
    setConvertDueAt(null);
  }

  async function handleConfirmConvertToTask() {
    if (!convertItem) return;
    const cleanTitle = convertTitle.trim();
    if (!cleanTitle) {
      toast.error("Please enter a task title.");
      return;
    }

    setConverting(true);
    try {
      const res = await api.convertClipboardToTask(convertItem.id, {
        title: cleanTitle,
        dueAt: convertDueAt,
      });

      toast.success("Converted to Todo task!");
      if (onConvertToTask) {
        onConvertToTask(res.task || cleanTitle);
      }
      setConvertItem(null);
    } catch (err) {
      toast.error(err.message || "Failed to convert to task");
    } finally {
      setConverting(false);
    }
  }

  async function handleAddTag(item) {
    const val = tagInputValue.trim().replace(/^#+/, "");
    if (!val) {
      setTagInputItemId(null);
      setTagInputValue("");
      return;
    }
    const cleanTag = `#${val.toLowerCase()}`;
    const currentTags = Array.isArray(item.tags) ? item.tags : [];
    if (currentTags.includes(cleanTag)) {
      setTagInputItemId(null);
      setTagInputValue("");
      return;
    }

    const nextTags = [...currentTags, cleanTag];
    try {
      const res = await api.updateClipboardTags(item.id, nextTags);
      if (onUpdateItem && res.item) {
        onUpdateItem(res.item);
      } else {
        item.tags = nextTags;
      }
      toast.success(`Added tag ${cleanTag}`);
    } catch (err) {
      toast.error(err.message || "Failed to add tag");
    } finally {
      setTagInputItemId(null);
      setTagInputValue("");
    }
  }

  async function handleRemoveTag(item, tagToRemove) {
    const currentTags = Array.isArray(item.tags) ? item.tags : [];
    const nextTags = currentTags.filter((t) => t.toLowerCase() !== tagToRemove.toLowerCase());
    try {
      const res = await api.updateClipboardTags(item.id, nextTags);
      if (onUpdateItem && res.item) {
        onUpdateItem(res.item);
      } else {
        item.tags = nextTags;
      }
      toast.info(`Removed tag ${tagToRemove}`);
    } catch (err) {
      toast.error(err.message || "Failed to remove tag");
    }
  }

  function getDomain(urlStr) {
    try {
      return new URL(urlStr).hostname.replace(/^www\./, "");
    } catch {
      return "";
    }
  }

  return (
    <section className="space-y-4" aria-label="Clipboard Vault">
      {/* Main Toolbar */}
      <div className="glass-panel rounded-2xl p-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {[
            { key: "all", label: "All", count: counts.all },
            { key: "text", label: "Texts", count: counts.text },
            { key: "image", label: "Images", count: counts.image },
          ].map((tab) => {
            const active = kindFilter === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                onClick={() => setKindFilter(tab.key)}
                className={cn(
                  "uiverse-btn-tactile inline-flex items-center gap-1.5 h-8 px-3 rounded-lg text-xs font-medium cursor-pointer transition-all",
                  active
                    ? "bg-[#171614] text-white border border-[#171614] shadow-xs"
                    : "bg-white/80 text-[#5c5952] hover:text-[#171614] border border-black/8 hover:bg-black/[0.04]"
                )}
              >
                {tab.label}
                <span
                  className={cn(
                    "rounded-full px-1.5 py-0.5 font-mono-code text-[10px]",
                    active ? "bg-white/20 text-white" : "bg-black/[0.06] text-[#5c5952]"
                  )}
                >
                  {tab.count}
                </span>
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-[#8a867d] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search clipboard…"
              className="h-8 w-44 rounded-lg border border-black/10 bg-white/95 pl-8 pr-2.5 text-xs text-[#171614] focus:outline-none focus:border-[#24478f]"
            />
          </div>

          {/* Download Options Dialog */}
          <Dialog open={downloadModalOpen} onOpenChange={setDownloadModalOpen}>
            <DialogTrigger asChild>
              <Button
                variant="primary"
                size="sm"
                disabled={items.length === 0 || downloading}
                className="uiverse-btn-tactile"
                title="Download copied texts and images with customized filters"
              >
                <Download className="w-3.5 h-3.5" />
                {downloading ? "Preparing…" : "Download…"}
              </Button>
            </DialogTrigger>

            <DialogContent
              title="Download Clipboard Vault"
              description="Export your copied texts, snippets, and images in structured format."
            >
              <div className="space-y-4 py-1">
                {/* Scope selector */}
                <div>
                  <label className="text-xs font-semibold text-[#171614] block mb-2">
                    What would you like to export?
                  </label>
                  <div className="grid grid-cols-3 gap-2">
                    {[
                      { id: "all", label: "Everything", sub: `${counts.all} items (ZIP)` },
                      { id: "texts", label: "Texts Only", sub: `${counts.text} items` },
                      { id: "images", label: "Images Only", sub: `${counts.image} items (ZIP)` },
                    ].map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setTargetScope(opt.id)}
                        className={cn(
                          "uiverse-btn-tactile p-3 rounded-xl border text-left cursor-pointer transition-all",
                          targetScope === opt.id
                            ? "border-[#24478f] bg-[#24478f]/5 ring-1 ring-[#24478f]"
                            : "border-black/10 hover:border-black/25 bg-white"
                        )}
                      >
                        <div className="text-xs font-medium text-[#171614]">{opt.label}</div>
                        <div className="text-[10px] text-[#5c5952] mt-0.5">{opt.sub}</div>
                      </button>
                    ))}
                  </div>
                </div>

                {/* Text format options */}
                {targetScope === "texts" && (
                  <div className="rounded-xl border border-black/10 bg-black/[0.02] p-3">
                    <label className="text-xs font-semibold text-[#171614] block mb-1.5">
                      Text File Format:
                    </label>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => setTextFormatChoice("txt")}
                        className={cn(
                          "uiverse-btn-tactile px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer border flex items-center gap-1.5",
                          textFormatChoice === "txt"
                            ? "bg-white text-[#171614] border-black/20 shadow-xs"
                            : "text-[#5c5952] border-transparent hover:bg-black/5"
                        )}
                      >
                        <FileText className="w-3.5 h-3.5" />
                        Single File (.txt)
                      </button>
                      <button
                        type="button"
                        onClick={() => setTextFormatChoice("zip")}
                        className={cn(
                          "uiverse-btn-tactile px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer border flex items-center gap-1.5",
                          textFormatChoice === "zip"
                            ? "bg-white text-[#171614] border-black/20 shadow-xs"
                            : "text-[#5c5952] border-transparent hover:bg-black/5"
                        )}
                      >
                        ZIP Archive (.zip)
                      </button>
                    </div>
                  </div>
                )}

                {/* URL Redaction / Strip URLs Toggle */}
                <div className="rounded-xl border border-black/10 bg-white p-3 flex items-center justify-between">
                  <div>
                    <div className="text-xs font-medium text-[#171614]">Strip Source URLs</div>
                    <div className="text-[11px] text-[#5c5952]">
                      Exclude website URLs from export text headers for clean sharing
                    </div>
                  </div>
                  <label className="relative inline-flex items-center cursor-pointer">
                    <input
                      type="checkbox"
                      checked={stripUrls}
                      onChange={(e) => setStripUrls(e.target.checked)}
                      className="sr-only peer"
                    />
                    <div className="w-9 h-5 bg-stone-300 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-[#24478f]"></div>
                  </label>
                </div>

                {/* Export Count & Summary */}
                <div className="text-xs text-[#5c5952] flex items-center justify-between pt-1">
                  <span className="flex items-center gap-1.5">
                    <Filter className="w-3.5 h-3.5 text-[#8a867d]" />
                    {search.trim()
                      ? `Exporting ${filtered.length} matching items ("${search.trim()}")`
                      : `Exporting ${filtered.length} stored item${filtered.length === 1 ? "" : "s"}.`}
                  </span>
                  <span className="font-mono-code text-[10px] text-[#8a867d]">
                    folio_{targetScope}_{formatDateTimeStamp()}
                  </span>
                </div>

                <div className="pt-2 flex justify-end gap-2 border-t border-black/8">
                  <Button
                    variant="ghost"
                    size="md"
                    onClick={() => setDownloadModalOpen(false)}
                  >
                    Cancel
                  </Button>
                  <Button
                    variant="primary"
                    size="md"
                    onClick={() => executeDownload()}
                    disabled={downloading || filtered.length === 0}
                    className="uiverse-btn-tactile"
                  >
                    <Download className="w-3.5 h-3.5" />
                    {downloading ? "Exporting…" : `Export (${filtered.length})`}
                  </Button>
                </div>
              </div>
            </DialogContent>
          </Dialog>

          <Button
            variant="danger"
            size="sm"
            onClick={onClearAll}
            disabled={items.length === 0}
            className="uiverse-btn-tactile"
          >
            <Trash2 className="w-3.5 h-3.5" />
            Clear
          </Button>
        </div>
      </div>

      {/* Tag Filter Bar (shows if any tags exist) */}
      {allTags.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5 px-1 py-1">
          <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[#8a867d] mr-1">
            <Tag className="w-3 h-3" />
            Filter Tag:
          </span>
          <button
            type="button"
            onClick={() => setTagFilter("all")}
            className={cn(
              "uiverse-tag-pill px-2.5 py-0.5 rounded-full text-xs font-mono-code cursor-pointer border transition-all",
              tagFilter === "all"
                ? "bg-[#171614] text-white border-[#171614]"
                : "bg-white/70 text-[#5c5952] border-black/10 hover:border-black/25"
            )}
          >
            All ({items.length})
          </button>
          {allTags.map((tag) => {
            const active = tagFilter === tag;
            const tagCount = items.filter(
              (it) => Array.isArray(it.tags) && it.tags.some((t) => t.toLowerCase() === tag)
            ).length;
            return (
              <button
                key={tag}
                type="button"
                onClick={() => setTagFilter(active ? "all" : tag)}
                className={cn(
                  "uiverse-tag-pill px-2.5 py-0.5 rounded-full text-xs font-mono-code cursor-pointer border transition-all",
                  active
                    ? "bg-[#24478f] text-white border-[#24478f]"
                    : "bg-white/70 text-[#5c5952] border-black/10 hover:border-black/25"
                )}
              >
                {tag}
                <span className="ml-1 opacity-75 text-[10px]">({tagCount})</span>
              </button>
            );
          })}
        </div>
      )}

      {/* Items List */}
      {filtered.length === 0 ? (
        <div className="glass-panel rounded-3xl py-14 px-6 text-center">
          <h2 className="font-serif-editorial text-2xl font-normal text-[#171614] m-0">
            {items.length === 0 ? "Clipboard Vault is empty" : "No clipboard items match"}
          </h2>
          <p className="mt-1.5 text-sm text-[#5c5952]">
            Copy text (Ctrl+C / Alt+Shift+T) or right-click any image → <strong>Copy Image to Folio Clipboard</strong> on any tab where the extension is enabled.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3">
          {filtered.map((item) => {
            const domain = item.sourceUrl ? getDomain(item.sourceUrl) : null;
            const methodLabel =
              item.captureMethod === "ocr"
                ? "OCR"
                : item.captureMethod === "selection"
                ? "Selection"
                : "Copy";

            return (
              <article
                key={item.id}
                className="uiverse-card-surface rounded-2xl border border-black/10 bg-white/95 p-4 shadow-xs"
              >
                {/* Card Header: Type Badge, Capture Method Badge, Domain Link, Timestamp */}
                <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
                  <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                    <span className="uiverse-badge">
                      {item.kind === "image" ? (
                        <ImageIcon className="w-3 h-3 text-[#24478f]" />
                      ) : (
                        <Type className="w-3 h-3 text-[#5c5952]" />
                      )}
                      {item.kind === "image" ? "Image" : "Text"}
                    </span>

                    {/* Capture Method Badge */}
                    <span
                      className={cn(
                        "uiverse-badge",
                        item.captureMethod === "ocr"
                          ? "bg-amber-50 text-amber-700 border-amber-200"
                          : item.captureMethod === "selection"
                          ? "bg-blue-50 text-blue-700 border-blue-200"
                          : "bg-stone-50 text-stone-600 border-stone-200"
                      )}
                      title={`Captured via ${methodLabel}`}
                    >
                      <Sparkles className="w-2.5 h-2.5" />
                      {methodLabel}
                    </span>

                    {/* Source Domain Pill */}
                    {item.sourceUrl && (
                      <a
                        href={item.sourceUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 rounded-full bg-black/[0.04] hover:bg-black/[0.08] px-2 py-0.5 text-[11px] font-medium text-[#24478f] transition-colors truncate max-w-[240px]"
                        title={item.sourceUrl}
                      >
                        <ExternalLink className="w-2.5 h-2.5 shrink-0" />
                        {domain || item.sourceTitle || "Source link"}
                      </a>
                    )}
                  </div>

                  <span className="font-mono-code text-[11px] text-[#8a867d]">
                    {new Date(item.createdAt).toLocaleString([], {
                      month: "short",
                      day: "numeric",
                      hour: "numeric",
                      minute: "2-digit",
                    })}
                  </span>
                </div>

                {/* Card Content */}
                {item.kind === "image" ? (
                  <div className="rounded-xl border border-black/8 bg-stone-50 p-2 inline-block">
                    <img
                      src={item.content}
                      alt={item.sourceTitle || "Copied image"}
                      className="max-h-64 max-w-full rounded-lg object-contain"
                    />
                  </div>
                ) : (
                  <p className="m-0 text-sm text-[#171614] whitespace-pre-wrap break-words leading-relaxed select-text">
                    {item.content}
                  </p>
                )}

                {/* Tag Chips Row */}
                <div className="mt-2.5 flex flex-wrap items-center gap-1">
                  {Array.isArray(item.tags) &&
                    item.tags.map((t) => (
                      <span
                        key={t}
                        className="uiverse-tag-pill inline-flex items-center gap-1 rounded-md bg-stone-100 hover:bg-stone-200/80 px-2 py-0.5 text-[11px] font-mono-code text-[#3d3a34] border border-black/8"
                      >
                        {t}
                        <button
                          type="button"
                          onClick={() => handleRemoveTag(item, t)}
                          className="text-[#8a867d] hover:text-[#b91c1c] cursor-pointer ml-0.5"
                          title={`Remove ${t}`}
                        >
                          <X className="w-2.5 h-2.5" />
                        </button>
                      </span>
                    ))}

                  {/* Add Tag Inline Creator */}
                  {tagInputItemId === item.id ? (
                    <div className="inline-flex items-center gap-1">
                      <input
                        type="text"
                        autoFocus
                        value={tagInputValue}
                        onChange={(e) => setTagInputValue(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") {
                            e.preventDefault();
                            handleAddTag(item);
                          } else if (e.key === "Escape") {
                            setTagInputItemId(null);
                            setTagInputValue("");
                          }
                        }}
                        placeholder="#tag"
                        className="h-6 w-24 rounded border border-[#24478f] bg-white px-1.5 text-xs font-mono-code focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => handleAddTag(item)}
                        className="inline-flex h-6 w-6 items-center justify-center rounded bg-[#171614] text-white text-xs cursor-pointer"
                        title="Add Tag"
                      >
                        <Check className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setTagInputItemId(null);
                          setTagInputValue("");
                        }}
                        className="inline-flex h-6 w-6 items-center justify-center rounded border border-black/10 bg-white text-[#5c5952] text-xs cursor-pointer"
                        title="Cancel"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        setTagInputItemId(item.id);
                        setTagInputValue("");
                      }}
                      className="inline-flex items-center gap-1 rounded-md border border-dashed border-black/15 bg-transparent px-2 py-0.5 text-[10px] font-mono-code text-[#8a867d] hover:text-[#171614] hover:border-black/30 cursor-pointer transition-all"
                    >
                      <Plus className="w-2.5 h-2.5" />
                      tag
                    </button>
                  )}
                </div>

                {/* Card Action Bar */}
                <div className="mt-3 pt-2.5 border-t border-black/8 flex flex-wrap items-center gap-1.5">
                  {item.kind === "text" ? (
                    <>
                      <Button
                        variant="secondary"
                        size="sm"
                        className="uiverse-btn-tactile"
                        onClick={async () => {
                          await navigator.clipboard.writeText(item.content);
                          toast.success("Copied text to clipboard");
                        }}
                      >
                        <ClipboardCopy className="w-3.5 h-3.5" />
                        Copy
                      </Button>
                      <Button
                        variant="secondary"
                        size="sm"
                        className="uiverse-btn-tactile"
                        onClick={() => handleDownloadSingleText(item)}
                        title="Download as .txt file"
                      >
                        <FileText className="w-3.5 h-3.5" />
                        Download .txt
                      </Button>
                      <Button
                        variant="secondary"
                        size="sm"
                        className="uiverse-btn-tactile font-medium text-[#24478f] border-[#24478f]/20 hover:bg-[#24478f]/5"
                        onClick={() => openConvertToTask(item)}
                        title="Schedule as Folio Todo Task"
                      >
                        <ListPlus className="w-3.5 h-3.5 text-[#24478f]" />
                        To Task…
                      </Button>
                    </>
                  ) : (
                    <Button
                      variant="secondary"
                      size="sm"
                      className="uiverse-btn-tactile"
                      onClick={() => handleDownloadSingleImage(item)}
                      title={`Download image (.${item.mimeType?.split("/")[1] || "png"})`}
                    >
                      <Download className="w-3.5 h-3.5" />
                      Download Image ({item.mimeType?.split("/")[1]?.replace("jpeg", "jpg") || "png"})
                    </Button>
                  )}

                  <Button
                    variant="danger"
                    size="sm"
                    className="uiverse-btn-tactile ml-auto"
                    onClick={() => onDeleteItem(item.id)}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Delete
                  </Button>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Convert to Task Popover Dialog */}
      <Dialog open={Boolean(convertItem)} onOpenChange={(open) => !open && setConvertItem(null)}>
        <DialogContent
          title="Convert to Todo Task"
          description="Review or edit task text and optionally assign a due date."
        >
          <div className="space-y-4 py-2">
            <div>
              <label className="block text-xs font-semibold text-[#171614] mb-1.5">
                Task Title
              </label>
              <textarea
                rows={3}
                value={convertTitle}
                onChange={(e) => setConvertTitle(e.target.value)}
                placeholder="Enter task title…"
                className="w-full rounded-xl border border-black/15 bg-white p-2.5 text-xs text-[#171614] focus:outline-none focus:border-[#24478f] leading-relaxed resize-y"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#171614] mb-1.5 flex items-center justify-between">
                <span>Due Date &amp; Time</span>
                <span className="text-[11px] font-normal text-[#8a867d]">
                  {convertDueAt
                    ? new Date(convertDueAt).toLocaleString([], {
                        month: "short",
                        day: "numeric",
                        hour: "numeric",
                        minute: "2-digit",
                      })
                    : "No deadline assigned"}
                </span>
              </label>

              {/* 1-Click Quick Time Chips */}
              <div className="flex flex-wrap items-center gap-1.5 mb-2.5">
                {[
                  { id: "none", label: "No Time", time: null },
                  { id: "1h", label: "+1h", time: () => getQuickDueTime("1h") },
                  { id: "tonight", label: "Tonight 7 PM", time: () => getQuickDueTime("tonight") },
                  { id: "tomorrow_9am", label: "Tomorrow 9 AM", time: () => getQuickDueTime("tomorrow_9am") },
                ].map((chip) => (
                  <button
                    key={chip.id}
                    type="button"
                    onClick={() => {
                      const t = typeof chip.time === "function" ? chip.time() : chip.time;
                      setConvertDueAt(t);
                    }}
                    className={cn(
                      "uiverse-btn-tactile inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-medium cursor-pointer border transition-all",
                      (chip.id === "none" && !convertDueAt) || (convertDueAt && chip.id !== "none")
                        ? "border-black/20 bg-stone-100 text-[#171614]"
                        : "border-black/8 bg-white text-[#5c5952] hover:bg-black/5"
                    )}
                  >
                    <Clock className="w-3 h-3" />
                    {chip.label}
                  </button>
                ))}
              </div>

              {/* Custom Datetime Input */}
              <div className="flex items-center gap-2">
                <input
                  type="datetime-local"
                  value={isoToDatetimeLocal(convertDueAt)}
                  onChange={(e) => {
                    if (!e.target.value) {
                      setConvertDueAt(null);
                    } else {
                      setConvertDueAt(new Date(e.target.value).toISOString());
                    }
                  }}
                  className="h-8 rounded-lg border border-black/15 bg-white px-2.5 text-xs text-[#171614] focus:outline-none focus:border-[#24478f]"
                />
                {convertDueAt && (
                  <button
                    type="button"
                    onClick={() => setConvertDueAt(null)}
                    className="text-xs text-[#b91c1c] hover:underline cursor-pointer"
                  >
                    Clear time
                  </button>
                )}
              </div>
            </div>

            <div className="pt-3 flex justify-end gap-2 border-t border-black/8">
              <Button
                variant="ghost"
                size="md"
                onClick={() => setConvertItem(null)}
              >
                Cancel
              </Button>
              <Button
                variant="primary"
                size="md"
                onClick={handleConfirmConvertToTask}
                disabled={converting || !convertTitle.trim()}
                className="uiverse-btn-tactile"
              >
                <ListPlus className="w-3.5 h-3.5" />
                {converting ? "Creating…" : "Create Todo Task"}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </section>
  );
}
