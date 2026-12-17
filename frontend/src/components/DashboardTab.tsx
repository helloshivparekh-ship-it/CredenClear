import React, { useState, useRef } from 'react';
import type { AuditRecord } from '../types';
import {
  FileText,
  CheckCircle2,
  AlertTriangle,
  XCircle,
  Upload,
  Sliders,
  Table,
  Search,
  Trash2,
  Eye,
  Wand2,
  X,
  FileUp,
  Lock,
  Unlock,
  Sparkles,
} from 'lucide-react';

export interface DemoSessionInfo {
  email: string;
  extracts_used: number;
  max_free_extracts: number;
  remaining_free_extracts: number;
}

interface DashboardTabProps {
  auditedRecords: AuditRecord[];
  onAuditFile: (file: File) => void;
  onClearTable: () => void;
  onInspectRecord: (record: AuditRecord) => void;
  rules: {
    glLimit: string;
    addlInsr: boolean;
    subrWvd: boolean;
    workersComp: boolean;
  };
  setRules: React.Dispatch<
    React.SetStateAction<{
      glLimit: string;
      addlInsr: boolean;
      subrWvd: boolean;
      workersComp: boolean;
    }>
  >;
  theme?: 'dark' | 'light';
  demoSession?: DemoSessionInfo | null;
  remainingFreeExtracts?: number;
  unlockLoading?: boolean;
  unlockError?: string | null;
  extractError?: string | null;
  onUnlockDemo?: (payload: {
    first_name: string;
    last_name: string;
    company_name: string;
    email: string;
  }) => void;
  onOpenQuoteModal?: () => void;
}

export const DashboardTab: React.FC<DashboardTabProps> = ({
  auditedRecords,
  onAuditFile,
  onClearTable,
  onInspectRecord,
  rules,
  setRules,
  theme = 'dark',
  demoSession = null,
  remainingFreeExtracts = 1,
  unlockLoading = false,
  unlockError = null,
  extractError = null,
  onUnlockDemo,
  onOpenQuoteModal,
}) => {
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [companyName, setCompanyName] = useState('');
  const [emailInput, setEmailInput] = useState(demoSession?.email || '');
  const [searchQuery, setSearchQuery] = useState('');
  const [isDragging, setIsDragging] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const isLight = theme === 'light';
  const isGateActive = typeof onUnlockDemo === 'function';
  const canUpload =
    !isGateActive || (Boolean(demoSession) && remainingFreeExtracts > 0);

  const total = auditedRecords.length;
  const compliant = auditedRecords.filter(
    (r) => r.compliance_status === 'COMPLIANT'
  ).length;
  const review = auditedRecords.filter(
    (r) => r.compliance_status === 'FLAGGED_FOR_REVIEW'
  ).length;
  const nonCompliant = auditedRecords.filter(
    (r) => r.compliance_status === 'NON_COMPLIANT'
  ).length;

  const cardBg = isLight
    ? 'bg-white border-slate-200 text-slate-900 shadow-sm'
    : 'bg-slate-900/60 border-slate-800 text-white shadow-sm';
  const subText = isLight ? 'text-slate-600' : 'text-slate-400';
  const mutedText = 'text-slate-500';
  const inputBg = isLight
    ? 'bg-slate-50 border-slate-300 text-slate-900 placeholder:text-slate-400'
    : 'bg-slate-950 border-slate-800 text-white placeholder:text-slate-500';

  const handleFileDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    if (!canUpload) return;
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      const file = e.dataTransfer.files[0];
      if (file.name.toLowerCase().endsWith('.pdf')) {
        setSelectedFile(file);
      } else {
        alert('Please upload a valid Certificate of Insurance PDF (.pdf).');
      }
    }
  };

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (!canUpload) return;
    if (e.target.files && e.target.files.length > 0) {
      const file = e.target.files[0];
      if (file.name.toLowerCase().endsWith('.pdf')) {
        setSelectedFile(file);
      } else {
        alert('Please upload a valid Certificate of Insurance PDF (.pdf).');
      }
    }
  };

  const handleUnlockSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (
      !onUnlockDemo ||
      !firstName.trim() ||
      !lastName.trim() ||
      !companyName.trim() ||
      !emailInput.trim()
    ) {
      return;
    }
    onUnlockDemo({
      first_name: firstName.trim(),
      last_name: lastName.trim(),
      company_name: companyName.trim(),
      email: emailInput.trim().toLowerCase(),
    });
  };

  const filteredRecords = auditedRecords.filter((r) => {
    const insured = (r.insured_name || '').toLowerCase();
    const producer = (r.producer_name || '').toLowerCase();
    const filename = (r.filename || r.file_name || '').toLowerCase();
    const q = searchQuery.toLowerCase();
    return insured.includes(q) || producer.includes(q) || filename.includes(q);
  });

  const getStatusBadge = (status: string) => {
    switch (status) {
      case 'COMPLIANT':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold bg-emerald-500/15 text-emerald-500 border border-emerald-500/25">
            <CheckCircle2 className="w-3 h-3" /> Compliant
          </span>
        );
      case 'FLAGGED_FOR_REVIEW':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold bg-amber-500/15 text-amber-500 border border-amber-500/25">
            <AlertTriangle className="w-3 h-3" /> Review
          </span>
        );
      default:
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold bg-rose-500/15 text-rose-500 border border-rose-500/25">
            <XCircle className="w-3 h-3" /> Non-Compliant
          </span>
        );
    }
  };

  return (
    <div className="space-y-6">
      {/* Metrics Row */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className={`border rounded-2xl p-5 flex items-center gap-4 ${cardBg}`}>
          <div className="w-12 h-12 rounded-xl bg-blue-500/10 text-blue-400 flex items-center justify-center border border-blue-500/20">
            <FileText className="w-6 h-6" />
          </div>
          <div>
            <span className="text-2xl font-bold tracking-tight">{total}</span>
            <small className={`block text-xs font-medium ${subText}`}>
              Total Audited
            </small>
          </div>
        </div>

        <div className={`border rounded-2xl p-5 flex items-center gap-4 ${cardBg}`}>
          <div className="w-12 h-12 rounded-xl bg-emerald-500/10 text-emerald-400 flex items-center justify-center border border-emerald-500/20">
            <CheckCircle2 className="w-6 h-6" />
          </div>
          <div>
            <span className="text-2xl font-bold tracking-tight">{compliant}</span>
            <small className={`block text-xs font-medium ${subText}`}>
              Compliant
            </small>
          </div>
        </div>

        <div className={`border rounded-2xl p-5 flex items-center gap-4 ${cardBg}`}>
          <div className="w-12 h-12 rounded-xl bg-amber-500/10 text-amber-400 flex items-center justify-center border border-amber-500/20">
            <AlertTriangle className="w-6 h-6" />
          </div>
          <div>
            <span className="text-2xl font-bold tracking-tight">{review}</span>
            <small className={`block text-xs font-medium ${subText}`}>
              Review Needed
            </small>
          </div>
        </div>

        <div className={`border rounded-2xl p-5 flex items-center gap-4 ${cardBg}`}>
          <div className="w-12 h-12 rounded-xl bg-rose-500/10 text-rose-400 flex items-center justify-center border border-rose-500/20">
            <XCircle className="w-6 h-6" />
          </div>
          <div>
            <span className="text-2xl font-bold tracking-tight">
              {nonCompliant}
            </span>
            <small className={`block text-xs font-medium ${subText}`}>
              Non-Compliant
            </small>
          </div>
        </div>
      </div>

      {/* Upload & Rules Section */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Upload Card + 1-Free-Demo Gate */}
        <div
          className={`lg:col-span-2 border rounded-2xl p-6 flex flex-col justify-between ${cardBg}`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
            <h3 className="text-sm font-semibold flex items-center gap-2">
              <Upload className="w-4 h-4 text-blue-400" /> Upload COI PDF
            </h3>
            {isGateActive && (
              <span
                className={`inline-flex items-center gap-1.5 text-xs font-semibold px-3 py-1 rounded-full border ${
                  remainingFreeExtracts > 0
                    ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/25'
                    : 'bg-rose-500/10 text-rose-400 border-rose-500/25'
                }`}
              >
                <Sparkles className="w-3.5 h-3.5" />
                {remainingFreeExtracts} free demo left
              </span>
            )}
          </div>

          {isGateActive && (
            <form
              onSubmit={handleUnlockSubmit}
              className={`mb-4 p-3.5 rounded-xl border ${
                isLight
                  ? 'bg-slate-50 border-slate-200'
                  : 'bg-slate-950/50 border-slate-800'
              }`}
            >
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 mb-2.5">
                <input
                  type="text"
                  required
                  placeholder="First name *"
                  value={firstName}
                  onChange={(e) => setFirstName(e.target.value)}
                  className={`w-full rounded-lg border px-3 py-2 text-xs focus:outline-none focus:border-blue-500 ${inputBg}`}
                />
                <input
                  type="text"
                  required
                  placeholder="Last name *"
                  value={lastName}
                  onChange={(e) => setLastName(e.target.value)}
                  className={`w-full rounded-lg border px-3 py-2 text-xs focus:outline-none focus:border-blue-500 ${inputBg}`}
                />
              </div>

              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
                <input
                  type="text"
                  required
                  placeholder="Company name *"
                  value={companyName}
                  onChange={(e) => setCompanyName(e.target.value)}
                  className={`sm:w-52 rounded-lg border px-3 py-2 text-xs focus:outline-none focus:border-blue-500 ${inputBg}`}
                />
                <div className="flex items-center gap-2 flex-1">
                  {demoSession ? (
                    <Unlock className="w-4 h-4 text-emerald-400 shrink-0" />
                  ) : (
                    <Lock className="w-4 h-4 text-blue-400 shrink-0" />
                  )}
                  <input
                    type="email"
                    required
                    placeholder="Work email *"
                    value={emailInput}
                    onChange={(e) => setEmailInput(e.target.value)}
                    className={`w-full rounded-lg border px-3 py-2 text-xs focus:outline-none focus:border-blue-500 ${inputBg}`}
                  />
                </div>
                <button
                  type="submit"
                  disabled={unlockLoading}
                  className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold transition-colors cursor-pointer shrink-0"
                >
                  {unlockLoading
                    ? 'Unlocking...'
                    : demoSession
                    ? 'Switch Email'
                    : 'Unlock Free Demo'}
                </button>
              </div>

              {unlockError && (
                <p className="text-xs text-rose-400 mt-2 mb-0">{unlockError}</p>
              )}
              {demoSession && !unlockError && (
                <p className="text-xs text-emerald-400 mt-2 mb-0">
                  Unlocked for <strong>{demoSession.email}</strong> (
                  {demoSession.extracts_used}/{demoSession.max_free_extracts}{' '}
                  used)
                </p>
              )}
            </form>
          )}

          <div
            onDragOver={(e) => {
              if (!canUpload) return;
              e.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={handleFileDrop}
            className={`border-2 border-dashed rounded-xl p-8 text-center flex flex-col items-center justify-center transition-all ${
              !canUpload
                ? 'border-slate-700/60 opacity-60 cursor-not-allowed'
                : isDragging
                ? 'border-blue-500 bg-blue-500/5'
                : isLight
                ? 'border-slate-300 hover:border-slate-400 bg-slate-50/70'
                : 'border-slate-800 hover:border-slate-700 bg-slate-950/40'
            }`}
          >
            {!selectedFile ? (
              <>
                <div className="w-14 h-14 rounded-2xl bg-blue-500/10 text-blue-400 flex items-center justify-center mb-3 border border-blue-500/20">
                  <FileUp className="w-7 h-7" />
                </div>
                <h4 className="text-sm font-bold mb-1">
                  {canUpload
                    ? 'Drag & Drop your ACORD 25 PDF here'
                    : remainingFreeExtracts <= 0 && demoSession
                    ? 'Free Demo Quota Reached (1/1 Used)'
                    : 'Unlock Free Demo Above to Upload a PDF'}
                </h4>
                <p className={`text-xs mb-4 ${subText}`}>
                  or browse your local files (Max 25MB)
                </p>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".pdf"
                  disabled={!canUpload}
                  className="hidden"
                  onChange={handleFileSelect}
                />
                {canUpload ? (
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold transition-colors cursor-pointer"
                  >
                    Browse Files
                  </button>
                ) : (
                  onOpenQuoteModal && (
                    <button
                      type="button"
                      onClick={onOpenQuoteModal}
                      className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold transition-colors cursor-pointer"
                    >
                      Request Custom Quote &amp; TMS Setup
                    </button>
                  )
                )}
              </>
            ) : (
              <div
                className={`flex items-center justify-between w-full p-4 rounded-xl border ${
                  isLight
                    ? 'bg-slate-50 border-slate-200'
                    : 'bg-slate-900 border-slate-800'
                }`}
              >
                <div className="flex items-center gap-3">
                  <FileText className="w-6 h-6 text-blue-400" />
                  <div className="text-left">
                    <strong className="text-sm block">
                      {selectedFile.name}
                    </strong>
                    <span className={`text-xs ${subText}`}>
                      Ready for compliance audit
                    </span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedFile(null)}
                  className="w-8 h-8 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white flex items-center justify-center transition-colors cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            )}
          </div>

          {extractError && (
            <div className="mt-3 p-3 rounded-xl bg-rose-500/10 border border-rose-500/25 text-xs text-rose-400 flex items-center justify-between gap-3">
              <span>{extractError}</span>
              {onOpenQuoteModal && (
                <button
                  type="button"
                  onClick={onOpenQuoteModal}
                  className="underline font-semibold shrink-0 cursor-pointer"
                >
                  Get Quote
                </button>
              )}
            </div>
          )}

          <button
            type="button"
            disabled={!selectedFile || !canUpload}
            onClick={() => {
              if (selectedFile && canUpload) {
                onAuditFile(selectedFile);
                setSelectedFile(null);
              }
            }}
            className="mt-4 w-full py-3 px-4 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:bg-slate-800 disabled:text-slate-500 text-white font-semibold text-sm flex items-center justify-center gap-2 shadow-lg shadow-blue-600/20 transition-all cursor-pointer disabled:cursor-not-allowed"
          >
            <Wand2 className="w-4 h-4" /> Run AI Compliance Audit
          </button>
        </div>

        {/* Rules Panel */}
        <div
          className={`border rounded-2xl p-6 flex flex-col justify-between ${cardBg}`}
        >
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-sm font-semibold flex items-center gap-2">
              <Sliders className="w-4 h-4 text-blue-400" /> Policy Thresholds
            </h3>
            <button
              type="button"
              onClick={() =>
                setRules({
                  glLimit: '1000000',
                  addlInsr: true,
                  subrWvd: false,
                  workersComp: false,
                })
              }
              className="text-xs text-blue-400 hover:underline font-medium cursor-pointer"
            >
              Reset Default
            </button>
          </div>

          <div className="space-y-4">
            <div>
              <label className={`block text-xs font-medium mb-1.5 ${subText}`}>
                Min. General Liability Limit ($)
              </label>
              <select
                value={rules.glLimit}
                onChange={(e) =>
                  setRules({ ...rules, glLimit: e.target.value })
                }
                className={`w-full border rounded-xl px-3 py-2 text-xs focus:outline-none focus:border-blue-500 ${inputBg}`}
              >
                <option value="500000">$500,000</option>
                <option value="1000000">$1,000,000 (Standard)</option>
                <option value="2000000">$2,000,000</option>
                <option value="5000000">$5,000,000</option>
              </select>
            </div>

            <div className="space-y-2.5 pt-1">
              <label className="flex items-center gap-2.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={rules.addlInsr}
                  onChange={(e) =>
                    setRules({ ...rules, addlInsr: e.target.checked })
                  }
                  className="rounded border-slate-700 text-blue-600 focus:ring-0 w-4 h-4"
                />
                <span className={`text-xs font-medium ${subText}`}>
                  Require Additional Insured (ADDL INSR)
                </span>
              </label>

              <label className="flex items-center gap-2.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={rules.subrWvd}
                  onChange={(e) =>
                    setRules({ ...rules, subrWvd: e.target.checked })
                  }
                  className="rounded border-slate-700 text-blue-600 focus:ring-0 w-4 h-4"
                />
                <span className={`text-xs font-medium ${subText}`}>
                  Require Subrogation Waived (SUBR WVD)
                </span>
              </label>

              <label className="flex items-center gap-2.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={rules.workersComp}
                  onChange={(e) =>
                    setRules({ ...rules, workersComp: e.target.checked })
                  }
                  className="rounded border-slate-700 text-blue-600 focus:ring-0 w-4 h-4"
                />
                <span className={`text-xs font-medium ${subText}`}>
                  Require Workers&apos; Compensation
                </span>
              </label>
            </div>
          </div>
        </div>
      </div>

      {/* Results Ledger Section */}
      <div className={`border rounded-2xl p-6 ${cardBg}`}>
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 mb-6">
          <h3 className="text-sm font-semibold flex items-center gap-2">
            <Table className="w-4 h-4 text-blue-400" /> Audit Ledger
          </h3>
          <div className="flex items-center gap-3 w-full sm:w-auto">
            <div className="relative flex-1 sm:w-64">
              <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder="Search insured or producer..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className={`w-full border rounded-xl pl-9 pr-3 py-2 text-xs focus:outline-none focus:border-blue-500 ${inputBg}`}
              />
            </div>
            <button
              type="button"
              onClick={onClearTable}
              className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" /> Clear All
            </button>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr
                className={`border-b text-[11px] font-semibold uppercase tracking-wider ${
                  isLight
                    ? 'border-slate-200 text-slate-500'
                    : 'border-slate-800 text-slate-400'
                }`}
              >
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4">Insured / Contractor</th>
                <th className="py-3 px-4">Producer / Agency</th>
                <th className="py-3 px-4">GL Limit</th>
                <th className="py-3 px-4">Expiration</th>
                <th className="py-3 px-4">Addl Insr</th>
                <th className="py-3 px-4">Confidence</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody
              className={`divide-y text-xs ${
                isLight ? 'divide-slate-200/80' : 'divide-slate-800/60'
              }`}
            >
              {filteredRecords.length === 0 ? (
                <tr>
                  <td colSpan={8} className={`py-12 text-center ${mutedText}`}>
                    <div className="flex flex-col items-center justify-center space-y-2">
                      <FileText className="w-8 h-8 opacity-40" />
                      <p>
                        {auditedRecords.length === 0
                          ? 'No certificates audited yet. Unlock the demo and upload a PDF above.'
                          : 'No matching records found.'}
                      </p>
                    </div>
                  </td>
                </tr>
              ) : (
                filteredRecords.map((record, index) => (
                  <tr
                    key={index}
                    className={`transition-colors ${
                      isLight ? 'hover:bg-slate-50' : 'hover:bg-slate-800/30'
                    }`}
                  >
                    <td className="py-3.5 px-4">
                      {getStatusBadge(record.compliance_status)}
                    </td>
                    <td className="py-3.5 px-4 font-semibold">
                      {record.insured_name || record.file_name || 'Unknown'}
                    </td>
                    <td className={`py-3.5 px-4 ${subText}`}>
                      {record.producer_name || 'N/A'}
                    </td>
                    <td className="py-3.5 px-4 font-mono">
                      {record.gl_limit ? (
                        `$${record.gl_limit.toLocaleString()}`
                      ) : (
                        <span className={mutedText}>N/A</span>
                      )}
                    </td>
                    <td className="py-3.5 px-4 font-mono">
                      {record.gl_expiration_date || (
                        <span className={mutedText}>Missing</span>
                      )}
                    </td>
                    <td className="py-3.5 px-4">
                      {record.has_additional_insured ? (
                        <span className="text-emerald-500 flex items-center gap-1 font-medium">
                          <CheckCircle2 className="w-3.5 h-3.5" /> Yes
                        </span>
                      ) : (
                        <span className="text-rose-500 flex items-center gap-1 font-medium">
                          <XCircle className="w-3.5 h-3.5" /> No
                        </span>
                      )}
                    </td>
                    <td className="py-3.5 px-4 font-mono">
                      {((record.confidence_score || 0) * 100).toFixed(0)}%
                    </td>
                    <td className="py-3.5 px-4 text-right">
                      <button
                        type="button"
                        onClick={() => onInspectRecord(record)}
                        className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-white font-medium text-xs inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                      >
                        <Eye className="w-3.5 h-3.5" /> Inspect
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
