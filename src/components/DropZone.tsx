import React, { useRef, useState } from 'react';
import { Upload } from 'lucide-react';
import { useI18n } from '../lib/i18n';

interface DropZoneProps {
  accept?: string;
  multiple?: boolean;
  onFiles: (files: File[]) => void;
  title?: string;
  subtitle?: string;
  compact?: boolean;
}

export const DropZone: React.FC<DropZoneProps> = ({
  accept,
  multiple = false,
  onFiles,
  title,
  subtitle,
  compact = false,
}) => {
  const { t } = useI18n();
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  const handleFileList = (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    const files = Array.from(fileList);
    onFiles(multiple ? files : [files[0]]);
  };

  return (
    <div
      role="button"
      tabIndex={0}
      aria-label={title ?? t('dropZoneTitle')}
      onClick={() => inputRef.current?.click()}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          inputRef.current?.click();
        }
      }}
      onDragOver={(e) => {
        e.preventDefault();
        setIsDragging(true);
      }}
      onDragLeave={() => setIsDragging(false)}
      onDrop={(e) => {
        e.preventDefault();
        setIsDragging(false);
        handleFileList(e.dataTransfer.files);
      }}
      className={`group flex cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
        compact ? 'px-5 py-6' : 'px-6 py-12'
      } ${
        isDragging
          ? 'border-blue-600 bg-blue-50/70 dark:border-blue-400 dark:bg-blue-950/30'
          : 'border-slate-300 bg-white hover:border-slate-400 hover:bg-slate-50/80 dark:border-slate-700 dark:bg-slate-900 dark:hover:border-slate-600 dark:hover:bg-slate-800/60'
      }`}
    >
      <input
        ref={inputRef}
        type="file"
        accept={accept}
        multiple={multiple}
        className="hidden"
        onChange={(e) => {
          handleFileList(e.target.files);
          e.target.value = '';
        }}
      />
      <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-lg border border-slate-200 bg-slate-50 text-slate-600 transition-colors group-hover:border-blue-200 group-hover:bg-blue-50 group-hover:text-blue-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:group-hover:border-blue-800 dark:group-hover:bg-blue-950/50 dark:group-hover:text-blue-400">
        <Upload className="h-5 w-5" />
      </div>
      <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
        {title ?? t('dropZoneTitle')}
      </p>
      <p className="mt-1 text-center text-xs text-slate-500 dark:text-slate-400">
        {subtitle ?? t('dropZoneSubtitle')}
      </p>
    </div>
  );
};
