import { useState } from 'react';
import { Download, Loader } from 'lucide-react';

interface ExportButtonProps {
  onExport: () => Promise<void> | void;
  className?: string;
}

export default function ExportButton({ onExport, className = '' }: ExportButtonProps) {
  const [isExporting, setIsExporting] = useState(false);

  const handleExport = async () => {
    if (isExporting) return;
    setIsExporting(true);
    try {
      await onExport();
    } catch (error) {
      console.error('Error generating PDF report:', error);
    } finally {
      setIsExporting(false);
    }
  };

  return (
    <button
      onClick={handleExport}
      disabled={isExporting}
      className={`relative overflow-hidden group py-2.5 px-5 bg-gradient-to-r from-emerald-500 to-teal-600 hover:from-emerald-600 hover:to-teal-700 text-white font-semibold rounded-xl shadow-lg shadow-emerald-500/10 hover:shadow-emerald-500/20 active:scale-[0.98] transition-all duration-200 flex items-center justify-center gap-2.5 border border-emerald-400/20 disabled:opacity-75 disabled:cursor-not-allowed ${className}`}
    >
      {isExporting ? (
        <>
          <Loader size={16} className="animate-spin text-teal-200" />
          <span className="animate-pulse">Generando Reporte...</span>
        </>
      ) : (
        <>
          <Download size={16} className="group-hover:translate-y-0.5 transition-transform duration-200 text-emerald-100" />
          <span>Exportar Reporte (PDF)</span>
        </>
      )}
    </button>
  );
}
