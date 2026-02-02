
import React, { useState, useEffect, useRef, useMemo } from 'react';
import { RecordData, OnOffStatus, FacilityStatus } from '../types';
import { 
  Camera, MapPin, Calendar, FileText, Trash2, Database, 
  Thermometer, Droplets, Zap, Activity, Clock, CheckCircle2,
  Loader2, BarChart3, TrendingUp, CalendarDays
} from 'lucide-react';

interface EntryFormProps {
  onSave: (record: RecordData) => Promise<void>;
  historicalRecord?: RecordData;
  allRecords: RecordData[];
}

const EntryForm: React.FC<EntryFormProps> = ({ onSave, historicalRecord, allRecords }) => {
  const [isSaving, setIsSaving] = useState(false);
  
  // フォームステート
  const [inspectionDate, setInspectionDate] = useState(new Date().toISOString().split('T')[0]);
  const [power100V, setPower100V] = useState('');
  const [pressureMpa, setPressureMpa] = useState('');
  const [waterTemp, setWaterTemp] = useState('');
  const [fanStatus, setFanStatus] = useState<OnOffStatus>(OnOffStatus.OFF);
  const [tapeHeaterStatus, setTapeHeaterStatus] = useState<OnOffStatus>(OnOffStatus.OFF);
  const [panelHeaterStatus, setPanelHeaterStatus] = useState<OnOffStatus>(OnOffStatus.OFF);
  const [roadHeaterStatus, setRoadHeaterStatus] = useState<OnOffStatus>(OnOffStatus.OFF);
  const [chlorineBefore, setChlorineBefore] = useState('');
  const [chlorineAfter, setChlorineAfter] = useState('');
  const [chlorineMeasured, setChlorineMeasured] = useState('');
  const [facilityStatus, setFacilityStatus] = useState<FacilityStatus>(FacilityStatus.GOOD);
  const [remarks, setRemarks] = useState('');
  const [photos, setPhotos] = useState<string[]>([]);
  const [location, setLocation] = useState<{ lat: number; lng: number }>({ lat: 40.8931, lng: 140.8583 });
  const [isLocating, setIsLocating] = useState(false);
  
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => { requestLocation(); }, []);

  // --- 電力詳細計算ロジック ---
  const powerStats = useMemo(() => {
    // 1. 前回値のあるレコードを新しい順に遡って探す
    let prevPowerRecord: RecordData | undefined;
    for (let i = allRecords.length - 1; i >= 0; i--) {
      if (allRecords[i].power100V && !isNaN(parseFloat(allRecords[i].power100V))) {
        prevPowerRecord = allRecords[i];
        break;
      }
    }

    const currentPowerVal = parseFloat(power100V);
    const prevPowerVal = prevPowerRecord ? parseFloat(prevPowerRecord.power100V) : NaN;
    
    // 使用量（差分）
    const usage = (!isNaN(currentPowerVal) && !isNaN(prevPowerVal)) ? (currentPowerVal - prevPowerVal) : null;

    // 日平均使用量
    let dailyAvg = null;
    if (usage !== null && prevPowerRecord) {
      const curr = new Date(inspectionDate).getTime();
      const prev = new Date(prevPowerRecord.inspectionDate).getTime();
      const days = Math.max(1, Math.round((curr - prev) / (1000 * 60 * 60 * 24)));
      dailyAvg = usage / days;
    }

    // 今年度累計 (4月1日基準)
    let fyTotal = '--';
    if (!isNaN(currentPowerVal)) {
      const currentInspectionDate = new Date(inspectionDate);
      const year = currentInspectionDate.getFullYear();
      // 4月1日より前なら前年の4/1、4月1日以降なら今年の4/1を開始日とする
      const fyStart = currentInspectionDate.getMonth() < 3 ? new Date(year - 1, 3, 1) : new Date(year, 3, 1);
      
      // 今年度の起点となる電力量を探す（年度開始後、最も古い記録の一個前の値、または今年度最初の記録）
      // ここでは簡易的に「今年度内(4/1以降)で最も古い記録の一個前」または「全記録の中で年度開始直前の値」を探します
      let startValue: number | null = null;
      const sorted = [...allRecords].sort((a, b) => new Date(a.inspectionDate).getTime() - new Date(b.inspectionDate).getTime());
      
      for (const rec of sorted) {
        if (new Date(rec.inspectionDate) >= fyStart && rec.power100V) {
          // 年度内最初のデータが見つかったら、その一つ前の記録の値を使う
          const idx = sorted.indexOf(rec);
          if (idx > 0 && sorted[idx-1].power100V) {
            startValue = parseFloat(sorted[idx-1].power100V);
          } else {
            // 前のデータがなければそのデータ自体を起点にする（累計0からスタート）
            startValue = parseFloat(rec.power100V);
          }
          break;
        }
      }
      
      if (startValue !== null) {
        fyTotal = (currentPowerVal - startValue).toFixed(2);
      } else if (prevPowerVal) {
        // 年度をまたぐ最初の入力などの場合
        fyTotal = "0.00";
      }
    }

    return {
      prevDate: prevPowerRecord?.inspectionDate,
      prevValue: prevPowerRecord?.power100V,
      usage: usage !== null ? usage.toFixed(2) : '--',
      dailyAvg: dailyAvg !== null ? dailyAvg.toFixed(2) : '--',
      fyTotal
    };
  }, [power100V, allRecords, inspectionDate]);

  const requestLocation = () => {
    setIsLocating(true);
    if ('geolocation' in navigator) {
      navigator.geolocation.getCurrentPosition(
        (p) => { setLocation({ lat: p.coords.latitude, lng: p.coords.longitude }); setIsLocating(false); },
        () => setIsLocating(false)
      );
    }
  };

  const resizeImage = (base64: string): Promise<string> => {
    return new Promise((resolve) => {
      const img = new Image();
      img.src = base64;
      img.onload = () => {
        const canvas = document.createElement('canvas');
        const MAX_WIDTH = 1200;
        let width = img.width;
        let height = img.height;
        if (width > MAX_WIDTH) { height *= MAX_WIDTH / width; width = MAX_WIDTH; }
        canvas.width = width; canvas.height = height;
        const ctx = canvas.getContext('2d');
        ctx?.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL('image/jpeg', 0.8));
      };
    });
  };

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (files && photos.length < 3) {
      const reader = new FileReader();
      reader.onload = async (event) => {
        if (event.target?.result) {
          const resized = await resizeImage(event.target.result as string);
          setPhotos(prev => [...prev, resized].slice(0, 3));
        }
      };
      reader.readAsDataURL(files[0]);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSaving) return;
    setIsSaving(true);
    const newRecord: RecordData = {
      id: crypto.randomUUID(), inspectionDate, pressureMpa, waterTemp, fanStatus, tapeHeaterStatus,
      panelHeaterStatus, roadHeaterStatus, chlorineBefore, chlorineAfter, chlorineMeasured,
      facilityStatus, power100V, remarks, location, photos, createdAt: Date.now(),
    };
    try {
      await onSave(newRecord);
      setPower100V(''); setPressureMpa(''); setWaterTemp(''); setChlorineBefore('');
      setChlorineAfter(''); setChlorineMeasured(''); setRemarks(''); setPhotos([]);
    } finally { setIsSaving(false); }
  };

  const StatItem = ({ icon: Icon, label, value, unit }: { icon: any, label: string, value: string, unit?: string }) => (
    <div className="flex justify-between items-center py-2 border-b border-slate-100 last:border-0">
      <div className="flex items-center gap-2 text-slate-500">
        <Icon size={14} className="text-slate-400" />
        <span className="text-xs font-black">{label}</span>
      </div>
      <div className="flex items-baseline gap-1">
        <span className="text-sm font-black text-blue-800">{value}</span>
        {unit && <span className="text-[10px] font-black text-slate-400 uppercase">{unit}</span>}
      </div>
    </div>
  );

  return (
    <form onSubmit={handleSubmit} className="p-6 space-y-10 pb-44">
      <section>
        <label className="flex items-center gap-2 text-slate-800 font-black mb-1.5 text-lg">
          <Calendar size={20} className="text-blue-700" />
          <span>巡回日</span>
        </label>
        <input type="date" value={inspectionDate} onChange={(e) => setInspectionDate(e.target.value)} className="w-full p-4 text-xl border-2 border-slate-200 rounded-2xl focus:border-blue-600 outline-none font-bold bg-white" required />
      </section>

      <section>
        <label className="flex items-center gap-2 text-slate-800 font-black mb-1.5 text-lg">
          <Zap size={20} className="text-blue-700" />
          <span>100V電力</span>
        </label>
        <div className="relative mb-4">
          <input type="text" inputMode="numeric" value={power100V} onChange={(e) => setPower100V(e.target.value)} className="w-full p-4 pr-12 text-xl border-2 border-slate-200 rounded-2xl focus:border-blue-600 font-bold outline-none" placeholder="0" />
          <span className="absolute right-4 top-1/2 -translate-y-1/2 font-bold text-slate-400 text-xl">V</span>
        </div>

        <div className="bg-slate-50 border-2 border-slate-200 rounded-3xl p-5 shadow-inner space-y-1">
          <StatItem icon={CalendarDays} label="前回値巡回日" value={powerStats.prevDate || '--'} />
          <StatItem icon={Clock} label="前回値" value={powerStats.prevValue || '--'} unit="V" />
          <StatItem icon={BarChart3} label="使用量" value={powerStats.usage} unit="V" />
          <StatItem icon={TrendingUp} label="日平均使用量" value={powerStats.dailyAvg} unit="V/日" />
          <div className="pt-2 mt-1 border-t-2 border-dashed border-slate-200">
             <div className="flex justify-between items-center">
                <span className="text-xs font-black text-slate-600 uppercase tracking-tighter">今年度累計 (4/1~)</span>
                <span className="text-lg font-black text-blue-900">{powerStats.fyTotal} <small className="text-[10px] text-slate-400">V</small></span>
             </div>
          </div>
        </div>
      </section>

      {/* その他の入力項目（既存のまま） */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
        <section><label className="flex items-center gap-2 text-slate-800 font-black mb-1.5 text-lg"><Activity size={20} className="text-blue-700" /><span>圧力 MPa</span></label>
        <input type="text" inputMode="decimal" value={pressureMpa} onChange={(e) => setPressureMpa(e.target.value)} className="w-full p-4 text-xl border-2 border-slate-200 rounded-2xl focus:border-blue-600 font-bold outline-none" /></section>
        <section><label className="flex items-center gap-2 text-slate-800 font-black mb-1.5 text-lg"><Thermometer size={20} className="text-blue-700" /><span>水温 ℃</span></label>
        <input type="text" inputMode="decimal" value={waterTemp} onChange={(e) => setWaterTemp(e.target.value)} className="w-full p-4 text-xl border-2 border-slate-200 rounded-2xl focus:border-blue-600 font-bold outline-none" /></section>
      </div>

      <div className="grid grid-cols-2 gap-6 bg-slate-100/50 p-5 rounded-[2rem] border border-slate-200">
        {[{t:'換気扇',v:fanStatus,s:setFanStatus},{t:'テープヒータ',v:tapeHeaterStatus,s:setTapeHeaterStatus},{t:'パネルヒータ',v:panelHeaterStatus,s:setPanelHeaterStatus},{t:'ロードヒータ',v:roadHeaterStatus,s:setRoadHeaterStatus}].map((item,i)=>(
          <div key={i}><label className="text-xs font-black text-slate-500 mb-1 block">{item.t}</label>
          <select value={item.v} onChange={(e)=>item.s(e.target.value as OnOffStatus)} className="w-full p-4 text-xl border-2 border-slate-200 rounded-2xl bg-white font-black appearance-none text-center">
            <option value={OnOffStatus.ON}>ON</option><option value={OnOffStatus.OFF}>OFF</option>
          </select></div>
        ))}
      </div>

      <section className="space-y-6">
        <div><label className="flex items-center gap-2 text-slate-800 font-black mb-1.5 text-lg"><Droplets size={20} className="text-blue-700" /><span>計器残塩(校正前) mlg</span></label>
        <input type="text" inputMode="decimal" value={chlorineBefore} onChange={(e)=>setChlorineBefore(e.target.value)} className="w-full p-4 text-xl border-2 border-slate-200 rounded-2xl focus:border-blue-600 font-bold outline-none" /></div>
        <div><label className="flex items-center gap-2 text-slate-800 font-black mb-1.5 text-lg"><Droplets size={20} className="text-blue-700" /><span>計器残塩(校正後) mlg</span></label>
        <input type="text" inputMode="decimal" value={chlorineAfter} onChange={(e)=>setChlorineAfter(e.target.value)} className="w-full p-4 text-xl border-2 border-slate-200 rounded-2xl focus:border-blue-600 font-bold outline-none" /></div>
        <div><label className="flex items-center gap-2 text-slate-800 font-black mb-1.5 text-lg"><Droplets size={20} className="text-blue-700" /><span>実測残塩 mlg</span></label>
        <input type="text" inputMode="decimal" value={chlorineMeasured} onChange={(e)=>setChlorineMeasured(e.target.value)} className="w-full p-4 text-xl border-2 border-slate-200 rounded-2xl focus:border-blue-600 font-bold outline-none" /></div>
      </section>

      <section>
        <label className="flex items-center gap-2 text-slate-800 font-black mb-1.5 text-lg"><CheckCircle2 size={20} className="text-blue-700" /><span>施設状況</span></label>
        <select value={facilityStatus} onChange={(e)=>setFacilityStatus(e.target.value as FacilityStatus)} className="w-full p-5 text-xl border-2 rounded-2xl bg-white font-black appearance-none">
          <option value={FacilityStatus.GOOD}>良</option><option value={FacilityStatus.BAD}>不可</option>
        </select>
      </section>

      <section>
        <label className="flex items-center gap-2 text-slate-800 font-black mb-1.5 text-lg"><FileText size={20} className="text-blue-700" /><span>備考</span></label>
        <textarea value={remarks} onChange={(e)=>setRemarks(e.target.value)} className="w-full p-5 text-xl border-2 border-slate-200 rounded-[2rem] focus:border-blue-600 h-48 resize-none font-bold outline-none bg-white shadow-sm" placeholder="特記事項..."></textarea>
      </section>

      <div className="pt-10 space-y-12 border-t-2 border-slate-100">
        <section>
          <div className="flex justify-between items-end mb-4"><label className="flex items-center gap-2 text-slate-800 font-black text-lg"><MapPin size={20} className="text-blue-700" /><span>現場位置</span></label></div>
          <div className="w-full h-64 bg-slate-200 rounded-[2.5rem] overflow-hidden border-2 border-slate-200">
            <iframe width="100%" height="100%" frameBorder="0" src={`https://maps.google.com/maps?q=${location.lat},${location.lng}&z=17&output=embed`}></iframe>
          </div>
        </section>

        <section>
          <label className="flex items-center gap-2 text-slate-800 font-black mb-1.5 text-lg"><Camera size={20} className="text-blue-700" /><span>現場写真</span></label>
          <div className="grid grid-cols-3 gap-4">
            {photos.map((p,i)=>(
              <div key={i} className="aspect-square rounded-3xl overflow-hidden relative shadow-lg">
                <img src={p} className="w-full h-full object-cover" /><button type="button" onClick={()=>setPhotos(photos.filter((_,idx)=>idx!==i))} className="absolute top-2 right-2 bg-red-600 text-white p-2 rounded-full shadow-xl"><Trash2 size={16} strokeWidth={3} /></button>
              </div>
            ))}
            {photos.length<3 && (
              <button type="button" onClick={()=>fileInputRef.current?.click()} className="aspect-square rounded-3xl border-4 border-dashed border-slate-200 flex flex-col items-center justify-center text-slate-300 bg-slate-50"><Camera size={44} /><span className="text-xs font-black mt-2">撮影</span></button>
            )}
          </div>
          <input type="file" ref={fileInputRef} onChange={handlePhotoUpload} accept="image/*" capture="environment" className="hidden" />
        </section>
      </div>

      <div className="fixed bottom-0 left-0 right-0 p-6 bg-gradient-to-t from-white via-white/90 to-transparent max-w-3xl mx-auto z-50 pointer-events-none">
        <button type="submit" disabled={isSaving} className={`w-full py-6 rounded-[2rem] font-black text-2xl shadow-2xl transition-all flex items-center justify-center gap-4 pointer-events-auto border-b-4 ${isSaving?'bg-slate-400 border-slate-600':'bg-blue-700 border-blue-900 text-white active:translate-y-1 active:border-b-0'}`}>
          {isSaving?<Loader2 className="animate-spin" size={32}/>:<Database size={32}/>}{isSaving?'送信中...':'点検データを保存'}
        </button>
      </div>
    </form>
  );
};

export default EntryForm;
