import React, { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { X, ScanSearch, CheckCircle, AlertTriangle, Loader2, Send, RefreshCw, User } from 'lucide-react';
import ReactMarkdown from 'react-markdown';
import { identifyWaste, chatAboutWaste, isAiRequestInFlight } from '../services/aiService';
import imageCompression from 'browser-image-compression';
import {
  syncDeviceSession,
  loadSnapSortHistory,
  saveSnapSortHistory,
} from '../utils/deviceSession';

const SnapSortSidebar = ({ isOpen, onClose, image }) => {
  const [currentImage, setCurrentImage] = useState(image);
  const [messages, setMessages] = useState([]);
  const [latestAnalysis, setLatestAnalysis] = useState(null);
  const [isScanning, setIsScanning] = useState(false);
  const [input, setInput] = useState('');
  const [isChatting, setIsChatting] = useState(false);
  const [sessionReady, setSessionReady] = useState(false);

  const scrollRef = useRef(null);
  const fileInputRef = useRef(null);
  const lastAnalyzedImageRef = useRef(null);

  // Load history after IP session sync (clears history only when IP changes)
  useEffect(() => {
    let cancelled = false;
    (async () => {
      await syncDeviceSession();
      if (cancelled) return;
      const saved = loadSnapSortHistory();
      const restored = saved.messages || [];
      setMessages(restored);
      setLatestAnalysis(saved.latestAnalysis || null);
      const lastScan = [...restored].reverse().find((m) => m.role === 'scan_result');
      if (lastScan?.image) lastAnalyzedImageRef.current = lastScan.image;
      setSessionReady(true);
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  // Persist history whenever it changes
  useEffect(() => {
    if (!sessionReady) return;
    saveSnapSortHistory({ messages, latestAnalysis });
  }, [messages, latestAnalysis, sessionReady]);

  // Auto-analyze when a new image arrives from the modal / parent
  useEffect(() => {
    if (!isOpen || !image || !sessionReady) return;
    if (image === lastAnalyzedImageRef.current) return;
    runAnalysis(image);
  }, [isOpen, image, sessionReady]);

  useEffect(() => {
    if (scrollRef.current) scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
  }, [messages, isScanning, isChatting, isOpen]);

  const runAnalysis = async (imageSrc) => {
    if (!imageSrc || isScanning || isChatting || isAiRequestInFlight()) return;
    if (imageSrc === lastAnalyzedImageRef.current) return;

    lastAnalyzedImageRef.current = imageSrc;
    setCurrentImage(imageSrc);
    setIsScanning(true);

    try {
      const result = await identifyWaste(imageSrc);
      setLatestAnalysis(result);
      setMessages((prev) => [
        ...prev,
        {
          role: 'scan_result',
          image: imageSrc,
          data: result,
        },
      ]);
    } catch (error) {
      console.error('Analysis failed:', error);
      lastAnalyzedImageRef.current = null;
      setMessages((prev) => [
        ...prev,
        {
          role: 'error',
          text: 'System busy',
        },
      ]);
    } finally {
      setIsScanning(false);
    }
  };

  const handleScanNewClick = () => {
    if (fileInputRef.current) fileInputRef.current.click();
  };

  const handleFileChange = async (event) => {
    const file = event.target.files[0];
    if (!file) return;

    try {
      const options = {
        maxSizeMB: 0.2,
        maxWidthOrHeight: 800,
        useWebWorker: true,
      };
      const compressedFile = await imageCompression(file, options);
      const reader = new FileReader();
      reader.onloadend = () => {
        // Keep existing chat history; just analyze the new image
        runAnalysis(reader.result);
      };
      reader.readAsDataURL(compressedFile);
    } catch (error) {
      console.error('Compression Error:', error);
      const reader = new FileReader();
      reader.onloadend = () => runAnalysis(reader.result);
      reader.readAsDataURL(file);
    }

    event.target.value = '';
  };

  const handleSend = async (e) => {
    e.preventDefault();
    if (!input.trim() || !latestAnalysis || isChatting || isScanning || isAiRequestInFlight()) return;
    const q = input;
    setInput('');
    setMessages((prev) => [...prev, { role: 'user', text: q }]);
    setIsChatting(true);
    try {
      const ans = await chatAboutWaste(q, latestAnalysis, { genericError: true });
      setMessages((prev) => [...prev, { role: 'bot', text: ans }]);
    } catch (error) {
      console.error('Chat failed:', error);
      setMessages((prev) => [...prev, { role: 'error', text: 'System busy' }]);
    } finally {
      setIsChatting(false);
    }
  };

  if (!isOpen) return null;

  return createPortal(
    <div className="fixed inset-0 z-[100] flex justify-end font-sans">
      <input type="file" ref={fileInputRef} onChange={handleFileChange} accept="image/*" className="hidden" />
      <div className="absolute inset-0 bg-black/20 backdrop-blur-sm animate-in fade-in duration-300" onClick={onClose}></div>
      <div className="relative z-10 w-full md:w-[450px] bg-white h-full shadow-2xl flex flex-col animate-in slide-in-from-right duration-500">
        {/* HEADER */}
        <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between bg-white/90 backdrop-blur-md sticky top-0 z-20">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-full bg-[#1a4032] flex items-center justify-center text-[#C3F53C] shadow-sm">
              <ScanSearch size={20} />
            </div>
            <div>
              <h3 className="font-bold text-slate-900">Snap-Sort AI</h3>
              <p className="text-[10px] text-green-600 font-bold uppercase tracking-wider flex items-center gap-1">
                <span className="w-1.5 h-1.5 rounded-full bg-green-500 animate-pulse"></span>
                Online
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={handleScanNewClick}
              disabled={isScanning || isChatting}
              className="flex items-center gap-2 px-4 py-2 bg-[#1a4032] hover:bg-[#143026] text-[#C3F53C] rounded-full text-xs font-bold transition-all shadow-sm hover:shadow-md active:scale-95 disabled:opacity-60"
            >
              <RefreshCw size={14} />
              <span>Scan New</span>
            </button>
            <button
              onClick={onClose}
              className="p-2 hover:bg-red-50 hover:text-red-500 rounded-full transition-colors text-slate-400"
            >
              <X size={20} />
            </button>
          </div>
        </div>

        {/* FEED (Timeline) */}
        <div ref={scrollRef} className="flex-1 overflow-y-auto p-5 space-y-6 bg-slate-50/50 scroll-smooth">
          {messages.length === 0 && !isScanning && (
            <div className="text-center text-sm text-slate-400 py-10">
              Upload a waste item to get started.
            </div>
          )}

          {messages.map((msg, index) => {
            if (msg.role === 'scan_result') {
              const analysis = msg.data;
              const items =
                Array.isArray(analysis.items) && analysis.items.length > 0
                  ? analysis.items
                  : [
                      {
                        itemName: analysis.itemName,
                        isRecyclable: analysis.isRecyclable,
                        confidence: analysis.confidence,
                        reasoning: analysis.reasoning,
                        handlingTips: analysis.handlingTips,
                      },
                    ];
              const recyclableCount = items.filter((i) => i.isRecyclable).length;

              return (
                <div
                  key={index}
                  className="flex flex-col gap-4 animate-in fade-in slide-in-from-bottom-4 duration-500 mb-6"
                >
                  <div className="flex flex-col items-end gap-2">
                    <div className="w-[70%] bg-white p-1.5 rounded-2xl rounded-tr-none shadow-sm border border-slate-200">
                      <img src={msg.image} alt="Scanned" className="w-full h-auto rounded-xl" />
                    </div>
                    <span className="text-[10px] text-slate-400 font-medium mr-2">You • Scanned Image</span>
                  </div>

                  <div className="flex flex-col items-start gap-2">
                    <div className="w-8 h-8 rounded-full bg-[#1a4032] flex items-center justify-center text-[#C3F53C] mb-1">
                      <ScanSearch size={16} />
                    </div>
                    <div className="w-[95%] bg-white rounded-2xl rounded-tl-none shadow-lg overflow-hidden border border-slate-100 ring-1 ring-slate-100">
                      <div className="px-5 py-4 border-b border-slate-100 bg-slate-50/80">
                        <h4 className="font-bold text-sm text-slate-900">
                          {items.length === 1
                            ? items[0].itemName
                            : `${items.length} items detected`}
                        </h4>
                        <p className="text-[10px] font-medium uppercase tracking-wide text-slate-500 mt-0.5">
                          {items.length === 1
                            ? `${items[0].isRecyclable ? 'Recyclable' : 'Non-Recyclable'} • ${items[0].confidence}% Match`
                            : `${recyclableCount} recyclable · ${items.length - recyclableCount} not recyclable`}
                        </p>
                        {analysis.summary && items.length > 1 && (
                          <p className="text-xs text-slate-500 mt-2 leading-relaxed">{analysis.summary}</p>
                        )}
                      </div>

                      <div className="p-4 space-y-3">
                        {items.map((item, itemIdx) => (
                          <div
                            key={itemIdx}
                            className={`rounded-xl border p-4 ${
                              item.isRecyclable
                                ? 'bg-green-50/60 border-green-100'
                                : 'bg-orange-50/60 border-orange-100'
                            }`}
                          >
                            <div className="flex items-start gap-3">
                              {item.isRecyclable ? (
                                <CheckCircle className="text-green-600 shrink-0 mt-0.5" size={18} />
                              ) : (
                                <AlertTriangle className="text-orange-600 shrink-0 mt-0.5" size={18} />
                              )}
                              <div className="min-w-0 flex-1">
                                <div className="flex items-start justify-between gap-2">
                                  <h5
                                    className={`font-bold text-sm ${
                                      item.isRecyclable ? 'text-green-900' : 'text-orange-900'
                                    }`}
                                  >
                                    {item.itemName}
                                  </h5>
                                  <span
                                    className={`shrink-0 text-[10px] font-bold uppercase tracking-wide px-2 py-0.5 rounded-full ${
                                      item.isRecyclable
                                        ? 'bg-green-100 text-green-700'
                                        : 'bg-orange-100 text-orange-700'
                                    }`}
                                  >
                                    {item.isRecyclable ? 'Recyclable' : 'Not recyclable'}
                                  </span>
                                </div>
                                <p
                                  className={`text-[10px] font-medium mt-1 ${
                                    item.isRecyclable ? 'text-green-700' : 'text-orange-700'
                                  }`}
                                >
                                  {item.confidence}% Match
                                </p>
                                {item.reasoning && (
                                  <p className="text-xs text-slate-600 leading-relaxed mt-2">
                                    {item.reasoning}
                                  </p>
                                )}
                                {item.handlingTips?.length > 0 && (
                                  <ul className="mt-2 space-y-1">
                                    {item.handlingTips.map((tip, tipIdx) => (
                                      <li
                                        key={tipIdx}
                                        className="flex items-start gap-2 text-xs text-slate-600"
                                      >
                                        <div className="min-w-[4px] h-[4px] rounded-full bg-green-500 mt-1.5"></div>
                                        <span>{tip}</span>
                                      </li>
                                    ))}
                                  </ul>
                                )}
                              </div>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                </div>
              );
            }

            if (msg.role === 'error') {
              return (
                <div key={index} className="flex flex-col items-start gap-2 animate-in fade-in">
                  <div className="w-8 h-8 rounded-full bg-red-100 flex items-center justify-center text-red-600 mb-1">
                    <AlertTriangle size={16} />
                  </div>
                  <div className="bg-white px-5 py-4 rounded-2xl rounded-tl-none shadow-sm border border-red-100 text-red-600 text-sm">
                    {msg.text}
                  </div>
                </div>
              );
            }

            return (
              <div
                key={index}
                className={`flex gap-2 ${msg.role === 'user' ? 'justify-end' : 'justify-start'} animate-in fade-in slide-in-from-bottom-2`}
              >
                {msg.role === 'bot' && (
                  <div className="w-8 h-8 rounded-full bg-[#1a4032] flex items-center justify-center text-[#C3F53C] shrink-0">
                    <ScanSearch size={16} />
                  </div>
                )}
                <div
                  className={`max-w-[80%] px-4 py-3 rounded-2xl text-sm leading-relaxed shadow-sm ${
                    msg.role === 'user'
                      ? 'bg-[#1a4032] text-white rounded-tr-none'
                      : 'bg-white border border-slate-200 text-slate-700 rounded-tl-none'
                  }`}
                >
                  <ReactMarkdown
                    components={{
                      ul: ({ node, ...props }) => (
                        <ul className="list-disc pl-4 space-y-1 mt-2" {...props} />
                      ),
                      ol: ({ node, ...props }) => (
                        <ol className="list-decimal pl-4 space-y-1 mt-2" {...props} />
                      ),
                      li: ({ node, ...props }) => <li className="pl-1" {...props} />,
                      p: ({ node, ...props }) => <p className="mb-1 last:mb-0" {...props} />,
                      strong: ({ node, ...props }) => <span className="font-bold" {...props} />,
                    }}
                  >
                    {msg.text}
                  </ReactMarkdown>
                </div>
                {msg.role === 'user' && (
                  <div className="w-8 h-8 rounded-full bg-slate-100 flex items-center justify-center text-slate-400 shrink-0">
                    <User size={16} />
                  </div>
                )}
              </div>
            );
          })}

          {isScanning && (
            <div className="flex flex-col gap-4 animate-in fade-in mt-2">
              {currentImage && (
                <div className="flex flex-col items-end gap-2">
                  <div className="w-[70%] bg-white p-1.5 rounded-2xl rounded-tr-none shadow-sm border border-slate-200">
                    <img src={currentImage} alt="Analyzing" className="w-full h-auto rounded-xl" />
                  </div>
                  <span className="text-[10px] text-slate-400 font-medium mr-2">You • Scanned Image</span>
                </div>
              )}
              <div className="flex flex-col items-start gap-2">
                <div className="w-8 h-8 rounded-full bg-[#1a4032] flex items-center justify-center text-[#C3F53C] mb-1">
                  <ScanSearch size={16} />
                </div>
                <div className="bg-white px-5 py-4 rounded-2xl rounded-tl-none shadow-sm border border-slate-100 text-slate-600 text-sm flex items-center gap-3">
                  <Loader2 className="animate-spin text-green-600" size={18} />
                  <span>Identifying object...</span>
                </div>
              </div>
            </div>
          )}

          {isChatting && (
            <div className="flex gap-2 animate-in fade-in">
              <div className="w-8 h-8 rounded-full bg-[#1a4032] flex items-center justify-center text-[#C3F53C]">
                <ScanSearch size={16} />
              </div>
              <div className="bg-slate-100 px-4 py-2 rounded-full border border-slate-200">
                <Loader2 className="animate-spin text-slate-400" size={16} />
              </div>
            </div>
          )}

          <div className="h-4"></div>
        </div>

        {/* FOOTER */}
        <form onSubmit={handleSend} className="p-4 border-t border-slate-100 bg-white sticky bottom-0">
          <div className="relative flex items-center shadow-sm rounded-xl">
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder={latestAnalysis ? 'Ask a follow-up question...' : 'Waiting for result...'}
              disabled={!latestAnalysis || isChatting || isScanning}
              className="w-full pl-4 pr-12 py-3.5 bg-slate-50 border border-slate-200 rounded-xl text-sm outline-none focus:ring-2 focus:ring-[#1a4032] focus:border-transparent transition-all disabled:opacity-60 placeholder:text-slate-400"
            />
            <button
              type="submit"
              disabled={!input.trim() || !latestAnalysis || isChatting || isScanning}
              className="absolute right-2 p-2 bg-[#1a4032] text-white rounded-lg hover:bg-[#143026] disabled:opacity-0 disabled:scale-90 transition-all shadow-sm"
            >
              <Send size={16} />
            </button>
          </div>
          <div className="flex justify-center mt-2">
            <span className="text-[10px] text-slate-400">Powered by KanemWaste</span>
          </div>
        </form>
      </div>
    </div>,
    document.body
  );
};

export default SnapSortSidebar;
