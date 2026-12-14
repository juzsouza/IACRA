import React, { useEffect, useState } from "react";
import {
  Users,
  GraduationCap,
  CalendarDays,
  Wallet,
  LayoutDashboard,
  Menu,
  X,
  Music,
  LogOut,
  RefreshCcw,
  FileText,
  Shield,
  Ban,
  ClipboardCheck,
  ShieldCheck,
  CheckCircle2,
  AlertTriangle,
  Share2,
  ChevronDown,
} from "lucide-react";
import { supabase } from "../lib/supabase";
import { motion, AnimatePresence } from "motion/react";
import { useAppStore } from "../store";
import { ClassAuditModal } from "./ClassAuditModal";
import { RaphaelBillingSimulatorModal } from "./RaphaelBillingSimulatorModal";
import { Calculator } from "lucide-react";
import { View } from "../utils/navigation";
import { iacraFeaturesEnabled, iacraTrackingEnabled } from "../lib/iacraFeatureGate";
import { useIacraFeaturePermissions } from "../hooks/useIacraFeaturePermissions";

interface LayoutProps {
  children: React.ReactNode;
  currentView: View;
  onViewChange: (view: View) => void;
}

export const Layout: React.FC<LayoutProps> = ({
  children,
  currentView,
  onViewChange,
}) => {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [isAuditModalOpen, setIsAuditModalOpen] = useState(false);
  const [isSimulatorModalOpen, setIsSimulatorModalOpen] = useState(false);
  const { currentUserProfile, pendingSyncCount, latestAuditSummary } = useAppStore();
  const featurePermissions = useIacraFeaturePermissions(currentUserProfile);

  const allNavItems = [
    { id: "dashboard", label: "Dashboard", icon: LayoutDashboard, roles: ["super_admin", "admin"] },
    { id: "prospects", label: "Pré-cadastros", icon: FileText, roles: ["super_admin", "admin"] },
    { id: "students", label: "Alunos", icon: Users, roles: ["super_admin", "admin", "teacher"] },
    { id: "enrollments", label: "Matrículas", icon: GraduationCap, roles: ["super_admin", "admin"] },
    { id: "digital_enrollment", label: "Matrícula digital", icon: FileText, roles: ["super_admin", "admin"] },
    { id: "enrollment_tracking", label: "Acompanhamento de Termos", icon: ClipboardCheck, roles: ["super_admin", "admin"] },
    { id: "rooms_admin", label: "Salas", icon: CalendarDays, roles: ["super_admin", "admin"] },
    { id: "permissions_manager", label: "Gerenciamento de Permissões", icon: Shield, roles: ["super_admin"] },
    { id: "affiliates", label: "Afiliados", icon: Share2, roles: ["super_admin", "admin"] },
    { id: "groups", label: "Grupos", icon: Users, roles: ["super_admin", "admin"] },
    { id: "not_eligible", label: "Não Elegíveis", icon: Ban, roles: ["super_admin", "admin"] },
    { id: "payments", label: "Pagamentos", icon: Wallet, roles: ["super_admin"] },
    { id: "teachers", label: "Professores", icon: GraduationCap, roles: ["super_admin", "admin"] },
    { id: "classes", label: "Aulas", icon: CalendarDays, roles: ["super_admin", "admin", "teacher"] },
    { id: "class_reports", label: "Relatórios de Aulas", icon: ClipboardCheck, roles: ["super_admin", "admin", "teacher"] },
    { id: "makeups", label: "Reposições", icon: RefreshCcw, roles: ["super_admin", "admin"] },
    { id: "finance", label: "Financeiro", icon: Wallet, roles: ["super_admin"] },
    { id: "financial_plans", label: "Planos", icon: Wallet, roles: ["super_admin"] },
    { id: "discount_rules", label: "Regras de Desconto", icon: Wallet, roles: ["super_admin"] },
    { id: "choir", label: "Coral", icon: Users, roles: ["super_admin", "admin"] },
    { id: "profiles", label: "Usuários", icon: Shield, roles: ["super_admin"] },
  ] as const;

  const userRole = currentUserProfile?.role;
  const navItems = userRole
    ? allNavItems.filter((item) => item.roles.includes(userRole) &&
      (iacraFeaturesEnabled() || (item.id !== 'digital_enrollment' && item.id !== 'rooms_admin' && item.id !== 'permissions_manager')) &&
      (item.id !== 'enrollment_tracking' || iacraTrackingEnabled()) &&
      (item.id !== 'digital_enrollment' || featurePermissions.digital_enrollment.view) &&
      (item.id !== 'enrollment_tracking' || featurePermissions.enrollment_tracking.view) &&
      (item.id !== 'rooms_admin' || featurePermissions.rooms.view))
    : [];

  const menuGroups = [
    { id: "students", label: "Alunos e Matrículas", itemIds: ["prospects", "students", "enrollments", "digital_enrollment", "enrollment_tracking", "not_eligible"] },
    { id: "academic", label: "Gestão Acadêmica", itemIds: ["classes", "teachers", "groups", "rooms_admin", "makeups", "class_reports", "choir"] },
    { id: "finance", label: "Financeiro", itemIds: ["finance", "payments", "financial_plans", "discount_rules"] },
    { id: "admin", label: "Administração", itemIds: ["affiliates", "profiles", "permissions_manager"] },
  ].map((group) => ({
    ...group,
    items: navItems.filter((item) => group.itemIds.includes(item.id)),
  })).filter((group) => group.items.length > 0);

  const [expandedGroups, setExpandedGroups] = useState<string[]>([]);

  useEffect(() => {
    const activeGroup = menuGroups.find((group) =>
      group.items.some((item) => item.id === currentView)
    );
    if (activeGroup) {
      setExpandedGroups((current) =>
        current.includes(activeGroup.id) ? current : [...current, activeGroup.id]
      );
    }
  }, [currentView]);

  return (
    <div className="min-h-screen bg-zinc-50 flex text-zinc-900 font-sans">
      {/* Mobile sidebar backdrop */}
      <AnimatePresence>
        {sidebarOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setSidebarOpen(false)}
            className="fixed inset-0 bg-black/20 z-40 lg:hidden backdrop-blur-sm"
          />
        )}
      </AnimatePresence>

      {/* Sidebar */}
      <motion.aside
        className={`fixed lg:static inset-y-0 left-0 z-50 w-64 bg-white border-r border-zinc-200 flex flex-col transition-transform duration-300 ease-in-out lg:translate-x-0 print:hidden ${
          sidebarOpen ? "translate-x-0" : "-translate-x-full"
        }`}
      >
        <div className="h-16 flex items-center px-6 border-b border-zinc-100">
          <Music className="w-6 h-6 text-indigo-600 mr-3" />
          <span className="font-semibold text-lg tracking-tight">
            MusicManager
          </span>
          <button
            onClick={() => setSidebarOpen(false)}
            className="ml-auto lg:hidden text-zinc-400 hover:text-zinc-600"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <nav className="flex-1 px-4 py-6 space-y-1 overflow-y-auto">
          {!userRole ? (
            <div className="p-3 bg-amber-50 border border-amber-200 rounded-xl text-amber-800 text-xs">
              <p className="font-semibold mb-1">Acesso Pendente</p>
              <p>Perfil de usuário não localizado ou sem nível de acesso configurado. Entre em contato com a coordenação.</p>
            </div>
          ) : (
            <>
              {navItems.filter((item) => item.id === "dashboard").map((item) => {
                const Icon = item.icon;
                const isActive = currentView === item.id;
                return (
                  <button
                    key={item.id}
                    onClick={() => {
                      onViewChange(item.id);
                      setSidebarOpen(false);
                    }}
                    className={`w-full flex items-center text-left px-3 py-2.5 text-sm font-medium rounded-xl transition-colors ${
                      isActive
                        ? "bg-indigo-50 text-indigo-700"
                        : "text-zinc-600 hover:bg-zinc-50 hover:text-zinc-900"
                    }`}
                  >
                    <Icon className={`w-5 h-5 mr-3 ${isActive ? "text-indigo-600" : "text-zinc-400"}`} />
                    {item.label}
                  </button>
                );
              })}

              {menuGroups.map((group) => {
                const isExpanded = expandedGroups.includes(group.id);
                const hasActiveItem = group.items.some((item) => item.id === currentView);
                return (
                  <div key={group.id} className="space-y-1">
                    <button
                      type="button"
                      aria-expanded={isExpanded}
                      onClick={() => setExpandedGroups((current) =>
                        isExpanded
                          ? current.filter((id) => id !== group.id)
                          : [...current, group.id]
                      )}
                      className={`w-full flex items-center justify-between px-3 py-2.5 text-left text-sm font-semibold rounded-xl transition-colors ${
                        hasActiveItem
                          ? "bg-indigo-50 text-indigo-700"
                          : "text-zinc-700 hover:bg-zinc-50"
                      }`}
                    >
                      <span>{group.label}</span>
                      <ChevronDown className={`w-4 h-4 text-zinc-400 transition-transform duration-200 ${isExpanded ? "rotate-180" : ""}`} />
                    </button>

                    <AnimatePresence initial={false}>
                      {isExpanded && (
                        <motion.div
                          initial={{ height: 0, opacity: 0 }}
                          animate={{ height: "auto", opacity: 1 }}
                          exit={{ height: 0, opacity: 0 }}
                          transition={{ duration: 0.18 }}
                          className="overflow-hidden"
                        >
                          <div className="ml-3 pl-3 border-l border-zinc-200 space-y-1">
                            {group.items.map((item) => {
                              const Icon = item.icon;
                              const isActive = currentView === item.id;
                              return (
                                <button
                                  key={item.id}
                                  onClick={() => {
                                    onViewChange(item.id);
                                    setSidebarOpen(false);
                                  }}
                                  className={`w-full flex items-center text-left px-3 py-2 text-sm font-medium rounded-lg transition-colors ${
                                    isActive
                                      ? "bg-indigo-50 text-indigo-700"
                                      : "text-zinc-600 hover:bg-zinc-50 hover:text-zinc-900"
                                  }`}
                                >
                                  <Icon className={`w-4 h-4 mr-3 flex-shrink-0 ${isActive ? "text-indigo-600" : "text-zinc-400"}`} />
                                  {item.label}
                                </button>
                              );
                            })}
                          </div>
                        </motion.div>
                      )}
                    </AnimatePresence>
                  </div>
                );
              })}
            </>
          )}
        </nav>

        <div className="p-4 border-t border-zinc-100">
          <div className="flex items-center px-3 py-2 justify-between">
            <div className="flex items-center min-w-0">
              <div className="w-8 h-8 rounded-full bg-indigo-100 text-indigo-700 flex items-center justify-center font-semibold text-sm flex-shrink-0">
                {currentUserProfile?.email ? currentUserProfile.email[0].toUpperCase() : "U"}
              </div>
              <div className="ml-3 min-w-0">
                <p className="text-sm font-semibold text-zinc-900 truncate">
                  {currentUserProfile?.role === "super_admin"
                    ? "Super Admin"
                    : currentUserProfile?.role === "admin"
                    ? "Admin"
                    : currentUserProfile?.role === "teacher"
                    ? "Professor"
                    : "Perfil Pendente"}
                </p>
                <p className="text-xs text-zinc-500 truncate">{currentUserProfile?.email}</p>
              </div>
            </div>
            <button
              onClick={() => supabase.auth.signOut()}
              className="p-2 text-zinc-400 hover:text-rose-600 hover:bg-rose-50 rounded-xl transition-colors"
              title="Sair"
            >
              <LogOut className="w-5 h-5" />
            </button>
          </div>
          <div className="mt-2 pt-2 border-t border-zinc-100 flex items-center justify-between px-3 text-[11px] text-zinc-400">
            <a
              href="/politica-de-privacidade"
              className="hover:text-zinc-600 hover:underline transition-colors"
            >
              Política de Privacidade
            </a>
            <span>EAVRA</span>
          </div>
        </div>
      </motion.aside>

      {/* Main content */}
      <main className="flex-1 flex flex-col min-w-0 overflow-hidden print:overflow-visible print:block">
        <header className="h-16 flex items-center justify-between px-4 sm:px-6 lg:px-8 bg-white border-b border-zinc-200 print:hidden">
          <button
            onClick={() => setSidebarOpen(true)}
            className="lg:hidden p-2 -ml-2 text-zinc-500 hover:text-zinc-700 rounded-lg hover:bg-zinc-100"
          >
            <Menu className="w-5 h-5" />
          </button>

          <div className="flex items-center space-x-3 ml-auto">
            {/* Sync & Integrity Status Indicator */}
            {currentUserProfile?.role === "teacher" ? (
              // FRIENDLY INDICATOR FOR TEACHERS: 🟢 Salvo e sincronizado / 🟠 Aguardando sincronização / 🔴 Não foi possível sincronizar
              pendingSyncCount > 0 ? (
                <div
                  id="layout-teacher-sync-status"
                  className="inline-flex items-center space-x-1.5 px-2.5 py-1 text-xs font-medium text-amber-800 bg-amber-50 border border-amber-200 rounded-lg shadow-2xs cursor-default"
                  title="Seus dados foram preservados com segurança neste computador e serão sincronizados assim que a conexão estiver disponível."
                >
                  <span className="w-2 h-2 rounded-full bg-amber-500 animate-pulse" />
                  <span>Aguardando sincronização</span>
                </div>
              ) : (
                <div
                  id="layout-teacher-sync-status"
                  className="inline-flex items-center space-x-1.5 px-2.5 py-1 text-xs font-medium text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-lg shadow-2xs cursor-default"
                  title="Todos os seus dados estão salvos e sincronizados."
                >
                  <span className="w-2 h-2 rounded-full bg-emerald-500" />
                  <span>Salvo e sincronizado</span>
                </div>
              )
            ) : (
              // TECHNICAL AUDIT INDICATORS FOR SUPER_ADMIN AND ADMIN
              <>
                {latestAuditSummary?.conflictCount && latestAuditSummary.conflictCount > 0 ? (
                  <button
                    id="layout-sync-status-conflict-btn"
                    onClick={() => setIsAuditModalOpen(true)}
                    className="inline-flex items-center space-x-1.5 px-2.5 py-1 text-xs font-bold text-rose-700 bg-rose-50 border border-rose-200 rounded-lg hover:bg-rose-100 transition-colors shadow-2xs"
                    title={`${latestAuditSummary.conflictCount} conflito(s) pedagógico(s) detectado(s). Clique para auditar.`}
                  >
                    <span className="w-2 h-2 rounded-full bg-rose-500 animate-pulse" />
                    <span>{latestAuditSummary.conflictCount} Conflito(s)</span>
                  </button>
                ) : latestAuditSummary?.manualCheckCount && latestAuditSummary.manualCheckCount > 0 ? (
                  <button
                    id="layout-sync-status-manual-check-btn"
                    onClick={() => setIsAuditModalOpen(true)}
                    className="inline-flex items-center space-x-1.5 px-2.5 py-1 text-xs font-bold text-amber-900 bg-amber-50 border border-amber-300 rounded-lg hover:bg-amber-100 transition-colors shadow-2xs"
                    title={`${latestAuditSummary.manualCheckCount} divergência(s) estrutural(is) detectada(s). Clique para auditar.`}
                  >
                    <span className="w-2 h-2 rounded-full bg-amber-500 animate-pulse" />
                    <span>{latestAuditSummary.manualCheckCount} Conferência(s)</span>
                  </button>
                ) : pendingSyncCount > 0 || (latestAuditSummary?.pendingCount && latestAuditSummary.pendingCount > 0) ? (
                  <button
                    id="layout-sync-status-pending-btn"
                    onClick={() => setIsAuditModalOpen(true)}
                    className="inline-flex items-center space-x-1.5 px-2.5 py-1 text-xs font-bold text-amber-800 bg-amber-50 border border-amber-300 rounded-lg hover:bg-amber-100 transition-colors shadow-2xs"
                    title={`${pendingSyncCount || latestAuditSummary?.pendingCount} pendência(s) local(is) aguardando sincronização com a nuvem. Clique para auditar.`}
                  >
                    <span className="w-2 h-2 rounded-full bg-amber-500 animate-pulse" />
                    <span>{pendingSyncCount || latestAuditSummary?.pendingCount} Pendência(s)</span>
                  </button>
                ) : (
                  <button
                    id="layout-sync-status-synced-btn"
                    onClick={() => setIsAuditModalOpen(true)}
                    className="inline-flex items-center space-x-1.5 px-2.5 py-1 text-xs font-medium text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-lg hover:bg-emerald-100 transition-colors shadow-2xs"
                    title="Todos os dados locais estão sincronizados com o Supabase. Clique para auditar."
                  >
                    <span className="w-2 h-2 rounded-full bg-emerald-500" />
                    <span>Sincronizado</span>
                  </button>
                )}

                <button
                  id="layout-open-simulator-btn"
                  onClick={() => setIsSimulatorModalOpen(true)}
                  className="inline-flex items-center space-x-1.5 px-2.5 py-1 text-xs font-semibold text-indigo-700 bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 rounded-lg transition-colors shadow-2xs"
                  title="Simulador de Faturamento por Aula - Prof. Raphael (Etapa 1)"
                >
                  <Calculator className="w-3.5 h-3.5 text-indigo-600" />
                  <span className="hidden md:inline">Simulador Raphael</span>
                </button>

                <button
                  id="layout-open-audit-btn"
                  onClick={() => setIsAuditModalOpen(true)}
                  className="p-1.5 text-zinc-500 hover:text-indigo-600 hover:bg-indigo-50 rounded-lg transition-colors"
                  title="Auditoria e Recuperação Segura de Dados"
                >
                  <ShieldCheck className="w-4 h-4" />
                </button>
              </>
            )}

            <span className="text-sm text-zinc-500 font-medium hidden sm:inline-block">
              {new Date().toLocaleDateString("pt-BR", {
                weekday: "long",
                year: "numeric",
                month: "long",
                day: "numeric",
              })}
            </span>
          </div>
        </header>

        <ClassAuditModal
          isOpen={isAuditModalOpen}
          onClose={() => setIsAuditModalOpen(false)}
        />

        <RaphaelBillingSimulatorModal
          isOpen={isSimulatorModalOpen}
          onClose={() => setIsSimulatorModalOpen(false)}
        />

        <div className="flex-1 overflow-y-auto p-4 sm:p-6 lg:p-8 print:p-0 print:overflow-visible">
          <motion.div
            key={currentView}
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            transition={{ duration: 0.2 }}
            className="max-w-7xl mx-auto print:max-w-none print:w-full"
          >
            {children}
          </motion.div>
        </div>
        <footer className="border-t border-zinc-200 bg-white px-4 py-3 text-center text-xs text-zinc-500 print:hidden">
          Desenvolvido por{" "}
          <a
            href="https://hostware.com.br/"
            target="_blank"
            rel="noopener noreferrer"
            className="font-medium text-indigo-600 hover:text-indigo-800 hover:underline"
          >
            Hostware Tecnologia e Soluções Digitais
          </a>
        </footer>
      </main>
    </div>
  );
};
