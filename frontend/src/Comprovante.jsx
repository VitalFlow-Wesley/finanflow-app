import { useRef, useState } from "react";
import { Camera, FileDown, FileText, X } from "lucide-react";
import { api } from "./app-shared.js";
import { parseReceiptText, pdfFirstPageToImage, prepareReceiptImage } from "./receipt-ocr.js";

export default function Comprovante({ onReady, onBack }) {
  const cameraRef = useRef(null), galleryRef = useRef(null), pdfRef = useRef(null);
  const [stage, setStage] = useState("select"), [progress, setProgress] = useState(0), [error, setError] = useState("");
  async function readFile(file) {
    if (!file) return;
    const isPdf = file.type === "application/pdf" || file.name?.toLowerCase().endsWith(".pdf");
    if (!isPdf && !['image/jpeg','image/png','image/webp'].includes(file.type)) return setError("Use JPG, PNG, WEBP ou PDF.");
    if (file.size > 10 * 1024 * 1024) return setError("O arquivo deve ter no máximo 10 MB.");
    setError(""); setStage("analyzing"); setProgress(5);
    let worker, preview = "";
    try {
      const source = isPdf ? await pdfFirstPageToImage(file) : file;
      preview = URL.createObjectURL(source);
      const image = await prepareReceiptImage(source);
      const { createWorker, OEM } = await import("tesseract.js");
      worker = await createWorker("por", OEM.LSTM_ONLY, { workerPath: "/ocr/worker.min.js", corePath: "/ocr", langPath: "/tessdata", logger: ({ status, progress: value }) => { if (status === "recognizing text") setProgress(35 + Math.round(value * 60)); } });
      const result = await worker.recognize(image);
      const learnedResponse = await api("/api/merchant-category-map").catch(() => ({ items: [] }));
      const learnedCategories = Object.fromEntries((learnedResponse.items || []).map((item) => [item.normalizedName, item.category]));
      const parsed = parseReceiptText(result.data.text, learnedCategories);
      onReady(parsed, preview);
    } catch (reason) {
      if (preview) onReady(parseReceiptText(""), preview, "Não conseguimos identificar todas as informações. Você pode preencher os dados manualmente.");
      else { setStage("select"); setError(reason?.message || "Não foi possível ler este arquivo."); }
    } finally { await worker?.terminate(); }
  }
  if (stage === "analyzing") return <section className="panel receipt-analyzing"><span className="receipt-scan-icon"><FileText size={42}/></span><h2>Analisando comprovante...</h2><p>Isso pode levar alguns segundos. A imagem é processada neste aparelho e não é enviada a serviços externos.</p><div className="receipt-progress"><i style={{width:`${progress}%`}}/></div><ul><li className={progress>10?"done":""}>Identificando texto</li><li className={progress>35?"done":""}>Extraindo informações</li><li className={progress>70?"done":""}>Reconhecendo estabelecimento</li><li className={progress>90?"done":""}>Sugerindo categoria</li></ul></section>;
  return <section className="panel receipt-source"><div className="panel-head receipt-source-head"><h2>Enviar comprovante</h2><button type="button" className="icon-close" aria-label="Fechar envio de comprovante" onClick={onBack}><X size={20}/></button></div><div className="receipt-source-grid"><button type="button" onClick={()=>cameraRef.current?.click()}><Camera size={27}/><span><strong>Tirar foto</strong><small>Abra a câmera do celular</small></span></button><button type="button" onClick={()=>galleryRef.current?.click()}><FileText size={27}/><span><strong>Escolher imagem</strong><small>Abra a galeria do celular</small></span></button><button type="button" onClick={()=>pdfRef.current?.click()}><FileDown size={27}/><span><strong>Escolher PDF</strong><small>Abra os arquivos do celular</small></span></button></div>{error&&<div className="status-box">{error}</div>}<input ref={cameraRef} hidden type="file" accept="image/*" capture="environment" onChange={e=>readFile(e.target.files?.[0])}/><input ref={galleryRef} hidden type="file" accept="image/jpeg,image/png,image/webp" onChange={e=>readFile(e.target.files?.[0])}/><input ref={pdfRef} hidden type="file" accept="application/pdf,.pdf" onChange={e=>readFile(e.target.files?.[0])}/></section>;
}
