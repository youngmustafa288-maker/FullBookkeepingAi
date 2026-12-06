import rules from '../../workflow/references/rules.md?raw'
import type { WorkflowId } from '../types'

const taskReferences: Record<WorkflowId, true> = {
  receipt: true,
  invoice: true,
  'purchase-expenses': true,
  'sales-collections': true,
  'claims-petty-cash': true,
  'payroll-inputs': true,
  'bank-reconciliation': true,
  reporting: true,
  auto: true,
  'month-end': true,
  recurring: true,
}

export interface ClientContextFiles {
  profile: string
  vendors: string
  glCodes: string
  policies: string
}

/** Builds the only context shape accepted by the server-side execution adapter. */
export function buildWorkflowContext(task: WorkflowId, client: ClientContextFiles) {
  return [
    '# Rules', rules,
    `# Current job: ${task}`,
    '# Client profile', client.profile,
    '# Approved vendor mappings', client.vendors,
    '# Allowed GL codes', client.glCodes,
    '# Client policies', client.policies,
  ].join('\n\n---\n\n')
}

export function routeWorkflow(input: { task_type?: string; filename?: string; fields?: Record<string, unknown> }): WorkflowId | 'unsupported_task' {
  const explicit = input.task_type?.toLowerCase()
  if (explicit && explicit in taskReferences) return explicit as WorkflowId
  const signal = `${input.filename ?? ''} ${Object.keys(input.fields ?? {}).join(' ')}`.toLowerCase()
  if (signal.includes('bank') || signal.includes('statement') || signal.includes('recon')) return 'bank-reconciliation'
  if (signal.includes('payroll') || signal.includes('payslip') || signal.includes('epf') || signal.includes('socso') || signal.includes('pcb')) return 'payroll-inputs'
  if (signal.includes('claim') || signal.includes('mileage') || signal.includes('petty')) return 'claims-petty-cash'
  if (signal.includes('sales') || signal.includes('customer') || signal.includes('pos') || signal.includes('marketplace')) return 'sales-collections'
  if (signal.includes('supplier') || signal.includes('purchase') || signal.includes('utility') || signal.includes('invoice') || signal.includes('sst') || signal.includes('due_date') || signal.includes('receipt') || signal.includes('merchant')) return 'purchase-expenses'
  if (signal.includes('trial_balance') || signal.includes('profit') || signal.includes('report')) return 'reporting'
  return 'unsupported_task'
}
