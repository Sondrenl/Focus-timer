import React, { useState, useRef, useEffect } from 'react';
import { Card } from '../ui/Card';
import { Button } from '../ui/Button';
import { Modal } from '../ui/Modal';
import { Download, Upload, Check, AlertTriangle, RefreshCw } from 'lucide-react';
import { BackupData } from '../../types/user';
import { toDateKey } from '../../utils/dates';
import {
  ImportBackupOptions,
  ImportBackupResult,
  validateBackupStructure,
  parseAndValidateBackupEntities,
  sanitizeBackupSettings,
} from '../../utils/backupSanitizers';

const MAX_IMPORT_FILE_BYTES = 10 * 1024 * 1024;

interface PendingImportPreview {
  backup: BackupData;
  sessionsCount: number;
  tagsCount: number;
  coffeeCount: number;
  skippedCount: number;
  cappedCoffeeCount: number;
  hasSettings: boolean;
  exportedDateLabel: string | null;
}

function pluralize(count: number, singular: string, plural: string): string {
  return `${count} ${count === 1 ? singular : plural}`;
}

interface DataManagementCardProps {
  exportBackup: () => BackupData;
  importBackup: (data: BackupData, options?: ImportBackupOptions) => Promise<ImportBackupResult>;
  statusMessage: string | null;
  errorMessage: string | null;
  onStatusMessage: (msg: string | null) => void;
  onErrorMessage: (msg: string | null) => void;
  isDisabled?: boolean;
  isOfflineUnavailable?: boolean;
  isImportOfflineUnavailable?: boolean;
}

export const DataManagementCard: React.FC<DataManagementCardProps> = ({
  exportBackup,
  importBackup,
  statusMessage,
  errorMessage,
  onStatusMessage,
  onErrorMessage,
  isDisabled = false,
  isOfflineUnavailable = false,
  isImportOfflineUnavailable = false,
}) => {
  const [exportedSuccess, setExportedSuccess] = useState(false);
  const [pendingImport, setPendingImport] = useState<PendingImportPreview | null>(null);
  const [overwriteSettings, setOverwriteSettings] = useState(false);
  const [isImporting, setIsImporting] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const exportTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const statusTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isMountedRef = useRef(true);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      if (exportTimeoutRef.current !== null) {
        clearTimeout(exportTimeoutRef.current);
      }
      if (statusTimeoutRef.current !== null) {
        clearTimeout(statusTimeoutRef.current);
      }
    };
  }, []);

  const isExportDisabled = isDisabled || isOfflineUnavailable || isImporting;
  const isImportDisabled = isDisabled || isImportOfflineUnavailable || isImporting;

  const scheduleClearStatus = () => {
    if (statusTimeoutRef.current !== null) {
      clearTimeout(statusTimeoutRef.current);
    }
    statusTimeoutRef.current = setTimeout(() => {
      statusTimeoutRef.current = null;
      if (isMountedRef.current) {
        onStatusMessage(null);
      }
    }, 5000);
  };

  const closeImportModal = () => {
    if (isImporting) return;
    setPendingImport(null);
    setOverwriteSettings(false);
  };

  const handleExportData = () => {
    if (isExportDisabled) return;
    const backup = exportBackup();
    const jsonStr = JSON.stringify(backup, null, 2);
    const blob = new Blob([jsonStr], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const dateStr = toDateKey(new Date());

    const a = document.createElement('a');
    a.href = url;
    a.download = `focus-timer-backup-${dateStr}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);

    setExportedSuccess(true);
    if (exportTimeoutRef.current !== null) {
      clearTimeout(exportTimeoutRef.current);
    }
    exportTimeoutRef.current = setTimeout(() => {
      exportTimeoutRef.current = null;
      if (isMountedRef.current) {
        setExportedSuccess(false);
      }
    }, 2500);
  };

  const handleSelectImportFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    onErrorMessage(null);
    onStatusMessage(null);

    if (file.size > MAX_IMPORT_FILE_BYTES) {
      onErrorMessage('Backup file is too large (maximum 10 MB allowed).');
      if (fileInputRef.current) fileInputRef.current.value = '';
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      try {
        const text = typeof reader.result === 'string' ? reader.result : '';
        const parsedRaw: unknown = JSON.parse(text);
        const validated = validateBackupStructure(parsedRaw);
        const sanitized = parseAndValidateBackupEntities(validated);
        const sanitizedSettings = sanitizeBackupSettings(validated.settings);
        const exportedMs = Date.parse(validated.exportedAt);

        if (!isMountedRef.current) return;
        setOverwriteSettings(false);
        setPendingImport({
          backup: validated,
          sessionsCount: sanitized.validSessions.length,
          tagsCount: sanitized.validTags.length,
          coffeeCount: sanitized.validCoffee.length,
          skippedCount:
            sanitized.skippedInvalidTags +
            sanitized.skippedInvalidSessions +
            sanitized.skippedInvalidCoffee,
          cappedCoffeeCount: sanitized.cappedCoffeeCups,
          hasSettings: sanitizedSettings !== null,
          exportedDateLabel: Number.isNaN(exportedMs)
            ? null
            : new Date(exportedMs).toLocaleDateString(),
        });
      } catch (err: unknown) {
        if (!isMountedRef.current) return;
        const msg =
          err instanceof Error ? err.message : 'Failed to read backup file.';
        onErrorMessage(msg);
      } finally {
        if (fileInputRef.current) fileInputRef.current.value = '';
      }
    };
    reader.onerror = () => {
      if (isMountedRef.current) {
        onErrorMessage('Failed to read backup file.');
      }
      if (fileInputRef.current) fileInputRef.current.value = '';
    };
    reader.readAsText(file);
  };

  const handleConfirmImport = async () => {
    if (!pendingImport || isImportDisabled) return;

    const backupToImport = pendingImport.backup;
    const shouldOverwriteSettings = pendingImport.hasSettings && overwriteSettings;
    setIsImporting(true);
    onErrorMessage(null);
    onStatusMessage(null);

    try {
      const result = await importBackup(backupToImport, {
        overwriteSettings: shouldOverwriteSettings,
      });
      if (!isMountedRef.current) return;
      setPendingImport(null);
      setOverwriteSettings(false);

      const parts = [
        pluralize(result.sessionsAdded, 'session', 'sessions'),
        pluralize(result.tagsAdded, 'tag', 'tags'),
        pluralize(result.coffeeAdded, 'coffee cup', 'coffee cups'),
      ];
      const suffix = result.settingsApplied ? ' and updated settings' : '';
      onStatusMessage(`Import complete! Added ${parts.join(', ')}${suffix}.`);
      scheduleClearStatus();
    } catch (err: unknown) {
      if (!isMountedRef.current) return;
      setPendingImport(null);
      setOverwriteSettings(false);
      const msg =
        err instanceof Error ? err.message : 'An error occurred during import.';
      onErrorMessage(msg);
    } finally {
      if (isMountedRef.current) {
        setIsImporting(false);
      }
    }
  };

  return (
    <>
      <Card variant="filled" className="p-6 bg-md-surface-container-low border border-md-outline-variant/20 flex flex-col gap-4">
        <div>
          <h3 className="text-base font-bold text-md-on-surface">Data Management</h3>
          <p className="text-xs text-md-on-surface-variant mt-1">
            Export or merge your backup data
          </p>
        </div>

        <div className="flex flex-col sm:flex-row gap-3 pt-2 border-t border-md-outline-variant/15">
          <Button
            variant="tonal"
            className="flex-1 justify-center"
            disabled={isExportDisabled}
            onClick={handleExportData}
          >
            {isOfflineUnavailable ? (
              <>
                <AlertTriangle className="w-4 h-4 mr-2" />
                <span>Reconnect to export</span>
              </>
            ) : isDisabled ? (
              <>
                <RefreshCw className="w-4 h-4 mr-2 animate-spin" />
                <span>Syncing...</span>
              </>
            ) : exportedSuccess ? (
              <>
                <Check className="w-4 h-4 mr-2 text-emerald-600" />
                <span>Exported!</span>
              </>
            ) : (
              <>
                <Download className="w-4 h-4 mr-2" />
                <span>Export</span>
              </>
            )}
          </Button>

          <Button
            variant="outlined"
            className="flex-1 justify-center"
            disabled={isImportDisabled}
            onClick={() => fileInputRef.current?.click()}
          >
            {isImportOfflineUnavailable ? (
              <>
                <AlertTriangle className="w-4 h-4 mr-2" />
                <span>Reconnect to import</span>
              </>
            ) : isImporting ? (
              <>
                <RefreshCw className="w-4 h-4 mr-2 animate-spin" />
                <span>Importing...</span>
              </>
            ) : isDisabled ? (
              <>
                <RefreshCw className="w-4 h-4 mr-2 animate-spin" />
                <span>Syncing...</span>
              </>
            ) : (
              <>
                <Upload className="w-4 h-4 mr-2" />
                <span>Import</span>
              </>
            )}
          </Button>

          <input
            ref={fileInputRef}
            type="file"
            accept=".json,application/json"
            onChange={handleSelectImportFile}
            className="hidden"
          />
        </div>

        {statusMessage && (
          <div className="p-3 rounded-2xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-700 text-xs font-semibold flex items-center gap-2">
            <Check className="w-4 h-4 shrink-0" />
            <span>{statusMessage}</span>
          </div>
        )}

        {errorMessage && (
          <div className="p-3 rounded-2xl bg-md-error/10 border border-md-error/20 text-md-error text-xs font-semibold flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{errorMessage}</span>
          </div>
        )}
      </Card>

      <Modal
        isOpen={pendingImport !== null}
        onClose={closeImportModal}
        dismissible={!isImporting}
        title="Import Backup"
      >
        {pendingImport && (
          <div className="flex flex-col gap-4">
            <div className="p-3 rounded-2xl bg-md-surface-container text-xs text-md-on-surface-variant flex flex-col gap-1.5">
              <p className="font-semibold text-md-on-surface">
                Merge with existing data
              </p>
              <p className="leading-relaxed">
                Existing sessions, tags, coffee cups, profile, and avatar are preserved. Duplicates are skipped automatically.
              </p>
              <div className="pt-1 border-t border-md-outline-variant/20 flex flex-col gap-1 tabular-nums">
                <span>• Sessions: {pendingImport.sessionsCount}</span>
                <span>• Tags: {pendingImport.tagsCount}</span>
                <span>• Coffee cups: {pendingImport.coffeeCount}</span>
                {pendingImport.exportedDateLabel && (
                  <span>• Exported: {pendingImport.exportedDateLabel}</span>
                )}
              </div>
              {(pendingImport.skippedCount > 0 || pendingImport.cappedCoffeeCount > 0) && (
                <p className="pt-1 text-[11px] text-amber-800">
                  {pendingImport.skippedCount > 0 &&
                    `${pluralize(pendingImport.skippedCount, 'invalid or future entry', 'invalid or future entries')} will be skipped. `}
                  {pendingImport.cappedCoffeeCount > 0 &&
                    `${pluralize(pendingImport.cappedCoffeeCount, 'coffee cup', 'coffee cups')} exceed the 50/day limit and will be skipped.`}
                </p>
              )}
            </div>

            {pendingImport.hasSettings && (
              <label className="flex items-start gap-2.5 p-3 rounded-2xl bg-amber-500/10 border border-amber-500/25 cursor-pointer text-xs text-amber-900">
                <input
                  type="checkbox"
                  checked={overwriteSettings}
                  disabled={isImporting}
                  onChange={(e) => setOverwriteSettings(e.target.checked)}
                  className="mt-0.5 accent-amber-600 shrink-0"
                />
                <div className="flex flex-col gap-0.5">
                  <span className="font-bold">
                    Overwrite current timer and audio settings
                  </span>
                  <span className="text-[11px] text-amber-900/90 leading-relaxed">
                    Enabling this replaces your current timer durations, auto-start, and audio preferences. Your profile, avatar, and notification permissions remain unchanged.
                  </span>
                </div>
              </label>
            )}

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-md-outline-variant/20">
              <Button
                variant="text"
                size="sm"
                disabled={isImporting}
                onClick={closeImportModal}
              >
                Cancel
              </Button>
              <Button
                variant="filled"
                size="sm"
                disabled={isImportDisabled}
                onClick={handleConfirmImport}
              >
                {isImporting
                  ? 'Importing...'
                  : pendingImport.hasSettings && overwriteSettings
                  ? 'Merge & Overwrite Settings'
                  : 'Merge Data'}
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </>
  );
};
