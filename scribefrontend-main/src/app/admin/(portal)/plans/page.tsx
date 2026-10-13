import Link from 'next/link'
import { Card } from '@/components/ui/Card'
import { Badge } from '@/components/ui/Badge'
import { StatusIndicator } from '@/components/ui/StatusIndicator'

export default function AdminPlansPage() {
  const plans = [
    {
      name: 'Free Community',
      price: '₹0 / mo',
      doctors: '1 Doctor seat',
      consultations: '100 consultations / mo',
      aiCredits: '500 AI credits',
      storage: '5 GB Storage',
      activeClinics: 1,
      status: 'active',
    },
    {
      name: 'Starter Clinic',
      price: '₹4,999 / mo',
      doctors: 'Up to 5 Doctors',
      consultations: '1,000 consultations / mo',
      aiCredits: '3,000 AI credits',
      storage: '50 GB Storage',
      activeClinics: 3,
      status: 'active',
    },
    {
      name: 'Professional Enterprise',
      price: '₹14,999 / mo',
      doctors: 'Up to 15 Doctors',
      consultations: '5,000 consultations / mo',
      aiCredits: '15,000 AI credits',
      storage: '200 GB Storage',
      activeClinics: 6,
      status: 'active',
      featured: true,
    },
    {
      name: 'Custom Hospital Tier',
      price: 'Contact Sales',
      doctors: 'Unlimited Seats',
      consultations: 'Unlimited consultations',
      aiCredits: 'Dedicated AI Processing',
      storage: '1 TB Dedicated BAA Storage',
      activeClinics: 2,
      status: 'active',
    },
  ]

  return (
    <div className="space-y-8 bg-canvas min-h-screen pb-12">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-line pb-6">
        <div>
          <span className="text-[11px] font-bold uppercase tracking-[0.16em] text-brand-600 bg-brand-50 px-2.5 py-1 rounded-md border border-brand-200">
            Platform SaaS Plans
          </span>
          <h1 className="text-2xl font-bold text-ink tracking-tight mt-1">Plans & Billing Management</h1>
          <p className="text-sm text-muted">
            Configure subscription tiers, monthly limits, and tenant clinic allocations.
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-6">
        {plans.map((plan) => (
          <Card
            key={plan.name}
            className={`p-6 flex flex-col justify-between relative overflow-hidden transition-all ${
              plan.featured ? 'border-2 border-brand-600 shadow-md bg-white' : 'bg-white border-line'
            }`}
          >
            {plan.featured && (
              <div className="absolute top-0 right-0 bg-brand-600 text-white text-[10px] font-bold uppercase tracking-wider px-3 py-1 rounded-bl-xl">
                Most Popular
              </div>
            )}
            <div>
              <h3 className="text-lg font-bold text-ink mb-1">{plan.name}</h3>
              <p className="text-2xl font-extrabold text-brand-700 mb-4">{plan.price}</p>
              
              <div className="space-y-2.5 text-xs text-slate-600 border-t border-line pt-4 mb-6">
                <div className="flex items-center gap-2">
                  <span className="text-emerald-500 font-bold">✓</span>
                  <span>{plan.doctors}</span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-emerald-500 font-bold">✓</span>
                  <span>{plan.consultations}</span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-emerald-500 font-bold">✓</span>
                  <span>{plan.aiCredits}</span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-emerald-500 font-bold">✓</span>
                  <span>{plan.storage}</span>
                </div>
              </div>
            </div>

            <div className="border-t border-line pt-4">
              <div className="flex justify-between items-center text-xs mb-3">
                <span className="text-muted">Active Clinics:</span>
                <span className="font-bold text-ink">{plan.activeClinics} clinics</span>
              </div>
              <button className="btn-secondary w-full text-xs py-2">
                Configure Tier
              </button>
            </div>
          </Card>
        ))}
      </div>
    </div>
  )
}
