import React, { useState } from 'react';
import { Client, Plan, CompanySettings, User as UserType } from '../types';
import { DigitalCardItem } from './DigitalCardItem';
import { exportElementToPdf, triggerNativePrint } from '../utils/printPdf';
import { getClientCode, canAccessBillingModule } from '../utils/formatters';
import { PrintableModalPortal } from './PrintableModalPortal';
import { PrintOrientationToggle, usePrintOrientation } from './PrintOrientationToggle';
import { X, User, Users, Printer, CheckCircle, XCircle, Download, Loader2, ShieldAlert, Sparkles } from 'lucide-react';

interface DigitalCardModalProps {
  client: Client;
  plan: Plan;
  settings?: CompanySettings;
  currentUser?: UserType | null;
  onClose: () => void;
  onGoToBilling?: () => void;
}

export const DigitalCardModal: React.FC<DigitalCardModalProps> = ({
  client,
  plan,
  settings,
  currentUser,
  onClose,
  onGoToBilling,
}) => {
  const isParticular = client.clientType === 'particular';
  const canGoToBilling = Boolean(onGoToBilling && (!currentUser || canAccessBillingModule(currentUser)));
  // 0: Titular, >0: dependente pelo índice
  const [selectedPersonIndex, setSelectedPersonIndex] = useState<number>(0);
  const [showScannerResult, setShowScannerResult] = useState<boolean>(false);
  const [orientation, setOrientation] = usePrintOrientation('card_single');
  const [isGeneratingPdf, setIsGeneratingPdf] = useState<boolean>(false);

  const isTitular = selectedPersonIndex === 0;
  const currentDependent = !isTitular ? client.dependents[selectedPersonIndex - 1] : null;

  const currentPatientName = isTitular ? client.name : (currentDependent?.name || '');
  const currentCardNumber = isTitular ? client.cardNumber : (currentDependent?.cardNumber || '');
  const currentCpf = isTitular ? client.cpf : (currentDependent?.cpf || '');
  const currentRole: 'Titular' | 'Dependente' = isTitular ? 'Titular' : 'Dependente';

  const relationshipMap: Record<string, string> = {
    spouse: 'Cônjuge',
    child: 'Filho(a)',
    parent: 'Pai/Mãe',
    other: 'Dependente',
  };

  const relationshipLabel = currentDependent ? relationshipMap[currentDependent.relationship] : undefined;
  const isBlocked = client.status === 'overdue' || client.status === 'blocked';

  const handlePrint = async () => {
    setIsGeneratingPdf(true);
    try {
      const printed = triggerNativePrint();
      if (!printed) {
        const safeName = currentPatientName.toLowerCase().replace(/[^a-z0-9]/g, '_');
        await exportElementToPdf('single-digital-card-container', {
          filename: `identificacao_${safeName}_${Date.now()}`,
          orientation,
          scale: 2,
          marginMm: 8,
          autoPrint: true,
        });
      }
    } catch (err) {
      console.error('Erro ao imprimir carteirinha:', err);
      triggerNativePrint();
    } finally {
      setIsGeneratingPdf(false);
    }
  };

  const handleDownloadPdf = async () => {
    setIsGeneratingPdf(true);
    try {
      const safeName = currentPatientName.toLowerCase().replace(/[^a-z0-9]/g, '_');
      await exportElementToPdf('single-digital-card-container', {
        filename: `identificacao_${safeName}_${Date.now()}`,
        orientation,
        scale: 2,
        marginMm: 8,
      });
    } finally {
      setIsGeneratingPdf(false);
    }
  };

  return (
    <PrintableModalPortal
      orientation={orientation}
      overlayClassName="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs overflow-y-auto"
      cardClassName={`bg-white rounded-2xl w-full p-6 shadow-2xl border border-slate-200 animate-in fade-in zoom-in-95 duration-200 transition-[max-width] duration-200 ${
        orientation === 'landscape' ? 'max-w-xl' : 'max-w-lg'
      }`}
    >
        {/* Header do Modal */}
        <div className="flex items-center justify-between pb-4 border-b border-slate-100 mb-5 print:hidden">
          <div>
            <h3 className="text-base font-bold text-slate-900">
              {isParticular ? 'Identificação do Paciente (Particular)' : 'Carteirinha Digital do Beneficiário'}
            </h3>
            <p className="text-xs text-slate-500">
              {isParticular
                ? 'Comprovante de identificação para emissão e atendimento de guias particulares.'
                : 'Apresente na rede credenciada de clínicas, laboratórios e farmácias.'}
            </p>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg hover:bg-slate-100 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Seletor de Titular ou Dependentes */}
        {client.dependents.length > 0 && (
          <div className="mb-5 print:hidden">
            <label className="block text-xs font-semibold text-slate-600 mb-2">
              Selecione o Cartão da Família:
            </label>
            <div className="flex flex-wrap gap-1.5 p-1 bg-slate-100 rounded-lg">
              <button
                onClick={() => {
                  setSelectedPersonIndex(0);
                  setShowScannerResult(false);
                }}
                className={`flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-all cursor-pointer ${
                  selectedPersonIndex === 0
                    ? 'bg-white text-sky-700 shadow-xs font-bold'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <User className="w-3.5 h-3.5" />
                <span className="truncate max-w-[140px]">{client.name.split(' ')[0]} (Titular)</span>
              </button>

              {client.dependents.map((dep, idx) => (
                <button
                  key={dep.id}
                  onClick={() => {
                    setSelectedPersonIndex(idx + 1);
                    setShowScannerResult(false);
                  }}
                  className={`flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-all cursor-pointer ${
                    selectedPersonIndex === idx + 1
                      ? 'bg-white text-sky-700 shadow-xs font-bold'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Users className="w-3.5 h-3.5" />
                  <span className="truncate max-w-[130px]">{dep.name.split(' ')[0]}</span>
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Alerta se o cliente estiver em atraso */}
        {isBlocked && (
          <div className="mb-4 p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-800 flex items-start justify-between gap-3 print:hidden">
            <div>
              <span className="font-bold">Atenção: Cartão Suspenso!</span> Mensalidade em atraso detectada. O atendimento com desconto pode ser recusado pelo credenciado até a regularização.
            </div>
            {canGoToBilling && (
              <button
                onClick={() => {
                  onClose();
                  onGoToBilling?.();
                }}
                className="shrink-0 px-2.5 py-1 text-xs font-semibold text-white bg-rose-600 rounded-md hover:bg-rose-700 transition-colors cursor-pointer"
              >
                Regularizar
              </button>
            )}
          </div>
        )}

        {/* Cartão renderizado com container de captura */}
        <div
          id="single-digital-card-container"
          data-print-content="true"
          className="py-2 bg-white rounded-xl"
        >
          {isParticular ? (
            <div className="rounded-2xl p-6 bg-gradient-to-br from-slate-900 via-amber-950/80 to-slate-900 text-white shadow-xl border border-amber-500/30 relative overflow-hidden">
              <div className="flex items-start justify-between mb-5">
                <div>
                  <div className="text-[10px] uppercase font-bold tracking-wider text-amber-300">
                    {settings?.companyName || settings?.systemName || 'BeneSaúde'} · Atendimento Particular
                  </div>
                  <h4 className="text-base font-bold text-white mt-0.5">Identificação do Paciente</h4>
                </div>
                <span className="px-2.5 py-0.5 text-[10px] font-bold uppercase rounded-full bg-amber-500/20 text-amber-300 border border-amber-500/40">
                  Particular (Avulso)
                </span>
              </div>

              <div className="p-3.5 rounded-xl bg-white/5 border border-white/10 mb-4">
                <div className="text-[10px] uppercase font-medium text-amber-200/80">Código de Identificação</div>
                <div className="text-xl font-mono font-bold tracking-wider text-amber-400">
                  {client.clientCode || getClientCode(client)}
                </div>
              </div>

              <div className="space-y-2 text-xs">
                <div>
                  <div className="text-[10px] text-slate-400">Nome do Paciente ({currentRole})</div>
                  <div className="font-semibold text-slate-100">{currentPatientName}</div>
                </div>
                <div className="grid grid-cols-2 gap-3 pt-1">
                  <div>
                    <div className="text-[10px] text-slate-400">CPF</div>
                    <div className="font-mono text-slate-200">{currentCpf}</div>
                  </div>
                  <div>
                    <div className="text-[10px] text-slate-400">Regime</div>
                    <div className="text-slate-200">Guias Avulsas</div>
                  </div>
                </div>
              </div>

              <div className="mt-4 pt-3 border-t border-white/10 flex items-center justify-between text-[10px] text-amber-200/80">
                <span>Sem carteirinha de convênio</span>
                <button
                  type="button"
                  onClick={() => setShowScannerResult(true)}
                  data-html2canvas-ignore="true"
                  className="underline hover:text-white cursor-pointer font-medium print:hidden"
                >
                  Testar validação no balcão
                </button>
              </div>
            </div>
          ) : (
            <DigitalCardItem
              clientName={client.name}
              patientName={currentPatientName}
              role={currentRole}
              relationshipLabel={relationshipLabel}
              cardNumber={currentCardNumber}
              cpf={currentCpf}
              planName={plan.name}
              status={client.status}
              settings={settings}
              onSimulateScan={() => setShowScannerResult(true)}
            />
          )}
        </div>

        {/* Resultado da simulação de scanner da clínica/recepção */}
        {showScannerResult && (
          <div className="mt-4 p-4 rounded-xl border border-slate-200 bg-slate-50 animate-in fade-in duration-200 print:hidden">
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-bold text-slate-700 uppercase tracking-wider">
                Simulador do Sistema Credenciado (Balcão)
              </span>
              <button
                onClick={() => setShowScannerResult(false)}
                className="text-xs text-slate-500 hover:text-slate-800 cursor-pointer"
              >
                Fechar
              </button>
            </div>

            {isParticular ? (
              <div className="flex items-start gap-3 p-3 rounded-lg bg-amber-100/70 border border-amber-200 text-amber-900">
                <CheckCircle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
                <div className="text-xs">
                  <div className="font-bold">Elegibilidade: PACIENTE PARTICULAR AUTORIZADO</div>
                  <div className="text-amber-800 mt-0.5">
                    Paciente: {currentPatientName} ({currentRole}) · CPF: {currentCpf}
                  </div>
                  <div className="text-amber-700 mt-1">
                    Modalidade Particular (sem vínculo de plano mensal). Atendimentos liberados mediante emissão de guia avulsa com pagamento prévio no balcão.
                  </div>
                </div>
              </div>
            ) : isBlocked ? (
              <div className="flex items-start gap-3 p-3 rounded-lg bg-rose-100/70 border border-rose-200 text-rose-900">
                <XCircle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
                <div className="text-xs">
                  <div className="font-bold">Elegibilidade: NÃO AUTORIZADO</div>
                  <div className="text-rose-800 mt-0.5">
                    Paciente: {currentPatientName} · CPF: {currentCpf}
                  </div>
                  <div className="text-rose-700 mt-1">
                    Motivo: Assinatura suspensa por pendência financeira. Solicite ao cliente para efetuar o pagamento da mensalidade via Pix para liberação imediata.
                  </div>
                </div>
              </div>
            ) : (
              <div className="flex items-start gap-3 p-3 rounded-lg bg-emerald-100/70 border border-emerald-200 text-emerald-900">
                <CheckCircle className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
                <div className="text-xs">
                  <div className="font-bold">Elegibilidade: BENEFÍCIO ATIVO E LIBERADO</div>
                  <div className="text-emerald-800 mt-0.5">
                    Paciente: {currentPatientName} ({currentRole})
                  </div>
                  <div className="text-emerald-700 mt-1">
                    Plano: {plan.name} · Descontos aplicáveis: Consultas (até 65%), Exames (até 70%), Medicamentos (até 45%).
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Rodapé de Ações com Orientação, Salvar PDF e Imprimir Funcionais */}
        <div className="mt-6 pt-4 border-t border-slate-100 space-y-3 print:hidden">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-slate-600">Orientação da Página:</span>
            <PrintOrientationToggle value={orientation} onChange={setOrientation} compact />
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleDownloadPdf}
              disabled={isGeneratingPdf}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg transition-colors cursor-pointer shadow-xs disabled:opacity-60"
            >
              {isGeneratingPdf ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>Gerando PDF...</span>
                </>
              ) : (
                <>
                  <Download className="w-3.5 h-3.5" />
                  <span>Salvar PDF (.pdf)</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={handlePrint}
              disabled={isGeneratingPdf}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors cursor-pointer disabled:opacity-60"
            >
              {isGeneratingPdf ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>Imprimindo...</span>
                </>
              ) : (
                <>
                  <Printer className="w-3.5 h-3.5" />
                  <span>Imprimir</span>
                </>
              )}
            </button>
          </div>

          <button
            onClick={onClose}
            className="px-4 py-1.5 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors cursor-pointer"
          >
            Fechar
          </button>
          </div>
        </div>
    </PrintableModalPortal>
  );
};
