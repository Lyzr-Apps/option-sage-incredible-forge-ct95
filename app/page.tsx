'use client'

import React, { useState, useEffect, useRef, useCallback } from 'react'
import { callAIAgent } from '@/lib/aiAgent'
import { listSchedules, getSchedule, getScheduleLogs, pauseSchedule, resumeSchedule, triggerScheduleNow, cronToHuman } from '@/lib/scheduler'
import type { Schedule, ExecutionLog } from '@/lib/scheduler'
import { cn } from '@/lib/utils'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Badge } from '@/components/ui/badge'
import { ScrollArea } from '@/components/ui/scroll-area'
import { Switch } from '@/components/ui/switch'
import { Label } from '@/components/ui/label'
import { Separator } from '@/components/ui/separator'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible'
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip'
import {
  RiDashboardLine,
  RiChat3Line,
  RiAlarmWarningLine,
  RiTimerLine,
  RiSendPlaneFill,
  RiNotification3Line,
  RiArrowUpSFill,
  RiArrowDownSFill,
  RiPulseLine,
  RiMenuLine,
  RiCloseLine,
  RiRefreshLine,
  RiAddLine,
  RiDeleteBinLine,
  RiPlayLine,
  RiPauseLine,
  RiArrowDownSLine,
  RiArrowUpSLine,
  RiShieldCheckLine,
  RiStockLine,
  RiLineChartLine,
  RiBarChartLine
} from 'react-icons/ri'

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const AGENT_IDS = {
  COORDINATOR: '699a45d030701b2ab68f9c2f',
  EVENT_NEWS: '699a45bde09fdeca7d49264a',
  GREEKS_OPTIONS: '699a45be77fba476f42d9fe9',
  TECHNICAL: '699a45be0b1942700968a9c7',
  STRATEGY: '699a45be0b1942700968a9c9',
  ALERT_MONITOR: '699a45e12248bbbc86582b46',
} as const

const SCHEDULE_ID = '699a45e7399dfadeac380dfb'

const AGENTS_INFO = [
  { id: AGENT_IDS.COORDINATOR, name: 'Market Intelligence Coordinator', role: 'Primary research orchestrator' },
  { id: AGENT_IDS.EVENT_NEWS, name: 'Event & News Agent', role: 'Tracks market events and news' },
  { id: AGENT_IDS.GREEKS_OPTIONS, name: 'Greeks & Options Chain Agent', role: 'Analyzes options greeks and chains' },
  { id: AGENT_IDS.TECHNICAL, name: 'Technical Patterns Agent', role: 'Identifies technical chart patterns' },
  { id: AGENT_IDS.STRATEGY, name: 'Strategy Synthesizer Agent', role: 'Synthesizes trading strategies' },
  { id: AGENT_IDS.ALERT_MONITOR, name: 'Alert Monitor Agent', role: 'Monitors market conditions for alerts' },
]

type ScreenType = 'dashboard' | 'research' | 'alerts' | 'schedule'

// ---------------------------------------------------------------------------
// Interfaces
// ---------------------------------------------------------------------------

interface AlertItem {
  instrument?: string
  condition?: string
  current_value?: number | string
  threshold?: number | string
  severity?: string
  suggested_action?: string
  timestamp?: string
}

interface ResearchResponse {
  query_summary?: string
  events_impact?: string
  greeks_snapshot?: string
  pattern_analysis?: string
  strategy_recommendations?: string
  overall_assessment?: string
  risk_warnings?: string
}

interface ChatMessage {
  id: string
  role: 'user' | 'assistant'
  content: string
  data?: ResearchResponse
  timestamp: string
}

interface ChatSession {
  id: string
  title: string
  messages: ChatMessage[]
  createdAt: string
}

interface AlertCondition {
  id: string
  instrument: string
  metric: string
  operator: string
  value: number
  enabled: boolean
}

// ---------------------------------------------------------------------------
// Utility Functions
// ---------------------------------------------------------------------------

function getMarketStatus(): { isOpen: boolean; label: string } {
  const now = new Date()
  const istOffset = 5.5 * 60 * 60 * 1000
  const istTime = new Date(now.getTime() + istOffset + now.getTimezoneOffset() * 60000)
  const hours = istTime.getHours()
  const minutes = istTime.getMinutes()
  const day = istTime.getDay()
  const totalMinutes = hours * 60 + minutes
  const isWeekday = day >= 1 && day <= 5
  const isMarketHours = totalMinutes >= 555 && totalMinutes <= 930
  return {
    isOpen: isWeekday && isMarketHours,
    label: isWeekday && isMarketHours ? 'LIVE' : 'CLOSED',
  }
}

function safeParseField(value: unknown): unknown {
  if (typeof value === 'string') {
    try {
      return JSON.parse(value)
    } catch {
      return value
    }
  }
  return value
}

function generateId(): string {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 9)
}

function formatTimestamp(ts: string | undefined | null): string {
  if (!ts) return 'N/A'
  try {
    const d = new Date(ts)
    return d.toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit' })
  } catch {
    return ts
  }
}

// ---------------------------------------------------------------------------
// Markdown Renderer
// ---------------------------------------------------------------------------

function formatInline(text: string) {
  const parts = text.split(/\*\*(.*?)\*\*/g)
  if (parts.length === 1) return text
  return parts.map((part, i) =>
    i % 2 === 1 ? (
      <strong key={i} className="font-semibold text-foreground">
        {part}
      </strong>
    ) : (
      <React.Fragment key={i}>{part}</React.Fragment>
    )
  )
}

function renderMarkdown(text: string) {
  if (!text) return null
  const str = typeof text === 'string' ? text : String(text)
  return (
    <div className="space-y-1.5">
      {str.split('\n').map((line, i) => {
        if (line.startsWith('### '))
          return <h4 key={i} className="font-semibold text-sm mt-3 mb-1 text-foreground">{line.slice(4)}</h4>
        if (line.startsWith('## '))
          return <h3 key={i} className="font-semibold text-base mt-3 mb-1 text-foreground">{line.slice(3)}</h3>
        if (line.startsWith('# '))
          return <h2 key={i} className="font-bold text-lg mt-4 mb-2 text-foreground">{line.slice(2)}</h2>
        if (line.startsWith('- ') || line.startsWith('* '))
          return <li key={i} className="ml-4 list-disc text-sm text-muted-foreground">{formatInline(line.slice(2))}</li>
        if (/^\d+\.\s/.test(line))
          return <li key={i} className="ml-4 list-decimal text-sm text-muted-foreground">{formatInline(line.replace(/^\d+\.\s/, ''))}</li>
        if (!line.trim()) return <div key={i} className="h-1" />
        return <p key={i} className="text-sm text-muted-foreground leading-relaxed">{formatInline(line)}</p>
      })}
    </div>
  )
}

// ---------------------------------------------------------------------------
// Error Boundary
// ---------------------------------------------------------------------------

class PageErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { hasError: boolean; error: string }
> {
  constructor(props: { children: React.ReactNode }) {
    super(props)
    this.state = { hasError: false, error: '' }
  }
  static getDerivedStateFromError(error: Error) {
    return { hasError: true, error: error.message }
  }
  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center bg-background text-foreground">
          <div className="text-center p-8 max-w-md">
            <h2 className="text-xl font-semibold mb-2">Something went wrong</h2>
            <p className="text-muted-foreground mb-4 text-sm">{this.state.error}</p>
            <button
              onClick={() => this.setState({ hasError: false, error: '' })}
              className="px-4 py-2 bg-primary text-primary-foreground rounded-md text-sm"
            >
              Try again
            </button>
          </div>
        </div>
      )
    }
    return this.props.children
  }
}

// ---------------------------------------------------------------------------
// Sample Data
// ---------------------------------------------------------------------------

const SAMPLE_ALERTS: AlertItem[] = [
  { instrument: 'NIFTY 24500 CE', condition: 'IV Rank crossed above 80', current_value: 82.5, threshold: 80, severity: 'HIGH', suggested_action: 'Consider selling options or hedging existing long positions', timestamp: '2025-02-21T10:30:00+05:30' },
  { instrument: 'BANKNIFTY', condition: 'PCR dropped below 0.7', current_value: 0.65, threshold: 0.7, severity: 'MEDIUM', suggested_action: 'Bearish sentiment building, consider protective puts', timestamp: '2025-02-21T10:15:00+05:30' },
  { instrument: 'RELIANCE 2800 PE', condition: 'OI Change exceeded 25%', current_value: '32%', threshold: '25%', severity: 'HIGH', suggested_action: 'Significant put writing detected, support at 2800 strengthening', timestamp: '2025-02-21T09:45:00+05:30' },
  { instrument: 'NIFTY', condition: 'Delta skew inverted', current_value: -0.15, threshold: 0, severity: 'LOW', suggested_action: 'Monitor for trend continuation, consider ratio spreads', timestamp: '2025-02-21T09:30:00+05:30' },
]

const SAMPLE_RESEARCH: ChatMessage[] = [
  {
    id: 'sample-1',
    role: 'user',
    content: 'Analyze NIFTY options chain for expiry 27 Feb',
    timestamp: '2025-02-21T09:00:00',
  },
  {
    id: 'sample-2',
    role: 'assistant',
    content: '',
    data: {
      query_summary: 'Analysis of NIFTY options chain for 27 Feb expiry with focus on OI distribution, IV surface, and key Greeks.',
      events_impact: '**Union Budget aftermath** continues to influence sentiment. FII selling pressure has moderated. **RBI MPC minutes** due on 22 Feb could trigger volatility. Global cues neutral with US markets at all-time highs.',
      greeks_snapshot: '**Max Pain**: 24,500 | **PCR**: 0.82\n- **24500 CE**: IV 14.2%, Delta 0.48, OI 1.2Cr\n- **24500 PE**: IV 15.1%, Delta -0.52, OI 95L\n- **IV Skew**: Slight put skew indicating mild bearish bias\n- **Gamma exposure**: Peak at 24500, suggesting pin action likely',
      pattern_analysis: '**NIFTY Daily**: Trading in ascending channel since 1 Feb.\n- **Support**: 24,200 (rising trendline) and 24,000 (horizontal)\n- **Resistance**: 24,650 (channel top) and 24,800 (previous swing high)\n- **RSI**: 58 - neutral with bullish bias\n- **MACD**: Positive crossover 3 days ago, momentum building',
      strategy_recommendations: '### Primary Strategy: Bull Put Spread\n- **Sell** 24300 PE @ 85\n- **Buy** 24100 PE @ 42\n- **Net Credit**: 43 points\n- **Max Risk**: 157 points\n- **Breakeven**: 24257\n- **Probability of Profit**: ~68%\n\n### Alternative: Iron Condor\n- Sell 24200-24700 strangle, buy 24000-24900 protection\n- Net credit: 78 points if range-bound thesis holds',
      overall_assessment: 'NIFTY is in a **cautiously bullish** phase. Options data suggests market makers are positioned for a **24,200-24,700 range** this week. The elevated put writing at 24,300 provides a strong support cushion. Any break above 24,650 could trigger a gamma squeeze towards 24,800.',
      risk_warnings: '**Key Risks:**\n- RBI MPC minutes on 22 Feb could spike IV by 2-3 points\n- FII flows remain unpredictable; any large sell-off could breach 24,200\n- Global risk: US PCE data on 28 Feb (post-expiry)\n- Theta decay accelerates significantly from 25 Feb onwards',
    },
    timestamp: '2025-02-21T09:01:00',
  },
]

// ---------------------------------------------------------------------------
// Sub-Components
// ---------------------------------------------------------------------------

function SeverityBadge({ severity }: { severity?: string }) {
  const s = (severity ?? '').toUpperCase()
  if (s === 'HIGH') return <Badge className="bg-red-500/20 text-red-400 border-red-500/30 hover:bg-red-500/30">HIGH</Badge>
  if (s === 'MEDIUM') return <Badge className="bg-yellow-500/20 text-yellow-400 border-yellow-500/30 hover:bg-yellow-500/30">MEDIUM</Badge>
  return <Badge className="bg-emerald-500/20 text-emerald-400 border-emerald-500/30 hover:bg-emerald-500/30">LOW</Badge>
}

function MetricTile({ label, value, change, isPositive }: { label: string; value: string; change: string; isPositive: boolean }) {
  return (
    <Card className="bg-card/80 backdrop-blur-md border-border/50 shadow-lg">
      <CardContent className="p-4">
        <p className="text-xs text-muted-foreground font-sans uppercase tracking-wider mb-1">{label}</p>
        <p className="text-2xl font-bold font-mono text-foreground">{value}</p>
        <div className={cn('flex items-center gap-1 mt-1 text-xs font-mono', isPositive ? 'text-emerald-400' : 'text-red-400')}>
          {isPositive ? <RiArrowUpSFill className="w-4 h-4" /> : <RiArrowDownSFill className="w-4 h-4" />}
          <span>{change}</span>
        </div>
      </CardContent>
    </Card>
  )
}

function ResearchSection({ title, content, icon, accentClass }: { title: string; content?: string; icon: React.ReactNode; accentClass?: string }) {
  const [isOpen, setIsOpen] = useState(true)
  const parsed = safeParseField(content)
  const displayContent = typeof parsed === 'string' ? parsed : JSON.stringify(parsed, null, 2)

  if (!content) return null

  return (
    <Collapsible open={isOpen} onOpenChange={setIsOpen}>
      <CollapsibleTrigger asChild>
        <button className={cn('w-full flex items-center justify-between p-3 rounded-lg transition-all duration-200 hover:bg-secondary/50', accentClass ?? 'bg-secondary/30')}>
          <div className="flex items-center gap-2">
            {icon}
            <span className="text-sm font-semibold text-foreground">{title}</span>
          </div>
          {isOpen ? <RiArrowUpSLine className="w-4 h-4 text-muted-foreground" /> : <RiArrowDownSLine className="w-4 h-4 text-muted-foreground" />}
        </button>
      </CollapsibleTrigger>
      <CollapsibleContent>
        <div className="px-3 py-2 mt-1">
          {renderMarkdown(displayContent)}
        </div>
      </CollapsibleContent>
    </Collapsible>
  )
}

function AlertCard({ alert, onDismiss }: { alert: AlertItem; onDismiss?: () => void }) {
  const [expanded, setExpanded] = useState(false)
  return (
    <Card className="bg-card/80 backdrop-blur-md border-border/50 shadow-md transition-all duration-200 hover:shadow-lg">
      <CardContent className="p-4">
        <div className="flex items-start justify-between gap-2">
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2 mb-1 flex-wrap">
              <span className="font-mono text-sm font-semibold text-foreground">{alert?.instrument ?? 'Unknown'}</span>
              <SeverityBadge severity={alert?.severity} />
            </div>
            <p className="text-sm text-muted-foreground truncate">{alert?.condition ?? 'No condition'}</p>
          </div>
          <div className="flex items-center gap-1">
            <button onClick={() => setExpanded(!expanded)} className="p-1 rounded hover:bg-secondary/50 transition-colors">
              {expanded ? <RiArrowUpSLine className="w-4 h-4 text-muted-foreground" /> : <RiArrowDownSLine className="w-4 h-4 text-muted-foreground" />}
            </button>
            {onDismiss && (
              <button onClick={onDismiss} className="p-1 rounded hover:bg-destructive/20 transition-colors">
                <RiCloseLine className="w-4 h-4 text-muted-foreground" />
              </button>
            )}
          </div>
        </div>
        {expanded && (
          <div className="mt-3 pt-3 border-t border-border/50 space-y-2">
            <div className="grid grid-cols-2 gap-2 text-xs">
              <div>
                <span className="text-muted-foreground">Current Value: </span>
                <span className="font-mono text-foreground">{alert?.current_value ?? 'N/A'}</span>
              </div>
              <div>
                <span className="text-muted-foreground">Threshold: </span>
                <span className="font-mono text-foreground">{alert?.threshold ?? 'N/A'}</span>
              </div>
            </div>
            {alert?.suggested_action && (
              <div className="text-xs">
                <span className="text-muted-foreground">Action: </span>
                <span className="text-foreground">{alert.suggested_action}</span>
              </div>
            )}
            <div className="text-xs text-muted-foreground">
              {formatTimestamp(alert?.timestamp)}
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  )
}

// ---------------------------------------------------------------------------
// Screen: Dashboard
// ---------------------------------------------------------------------------

function DashboardScreen({
  alerts,
  alertsLoading,
  onRefreshAlerts,
  recentResearch,
  onNavigateToResearch,
  sampleMode,
}: {
  alerts: AlertItem[]
  alertsLoading: boolean
  onRefreshAlerts: () => void
  recentResearch: ChatSession[]
  onNavigateToResearch: () => void
  sampleMode: boolean
}) {
  const displayAlerts = sampleMode && alerts.length === 0 ? SAMPLE_ALERTS : alerts

  return (
    <div className="space-y-6">
      {/* Metric Tiles */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <MetricTile label="NIFTY 50 Spot" value="24,478.50" change="+0.42%" isPositive={true} />
        <MetricTile label="BANKNIFTY Spot" value="51,236.80" change="-0.18%" isPositive={false} />
        <MetricTile label="India VIX" value="14.52" change="-3.21%" isPositive={true} />
        <MetricTile label="NIFTY PCR" value="0.82" change="+0.05" isPositive={true} />
      </div>

      {/* Two Column Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-5 gap-6">
        {/* Alert Feed - Left 60% */}
        <div className="lg:col-span-3">
          <Card className="bg-card/80 backdrop-blur-md border-border/50 shadow-lg">
            <CardHeader className="pb-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <RiAlarmWarningLine className="w-5 h-5 text-yellow-400" />
                  <CardTitle className="text-lg">Alert Feed</CardTitle>
                </div>
                <Button variant="outline" size="sm" onClick={onRefreshAlerts} disabled={alertsLoading} className="gap-1.5 text-xs">
                  <RiRefreshLine className={cn('w-3.5 h-3.5', alertsLoading && 'animate-spin')} />
                  {alertsLoading ? 'Scanning...' : 'Refresh Alerts'}
                </Button>
              </div>
              <CardDescription>Real-time market condition alerts from the Alert Monitor Agent</CardDescription>
            </CardHeader>
            <CardContent>
              <ScrollArea className="h-[400px] pr-2">
                <div className="space-y-3">
                  {displayAlerts.length === 0 ? (
                    <div className="text-center py-12 text-muted-foreground">
                      <RiAlarmWarningLine className="w-10 h-10 mx-auto mb-3 opacity-30" />
                      <p className="text-sm">No alerts yet. Click "Refresh Alerts" to scan the market.</p>
                    </div>
                  ) : (
                    displayAlerts.map((alert, idx) => (
                      <AlertCard key={`alert-${idx}`} alert={alert} />
                    ))
                  )}
                </div>
              </ScrollArea>
            </CardContent>
          </Card>
        </div>

        {/* Recent Research - Right 40% */}
        <div className="lg:col-span-2">
          <Card className="bg-card/80 backdrop-blur-md border-border/50 shadow-lg">
            <CardHeader className="pb-3">
              <div className="flex items-center gap-2">
                <RiChat3Line className="w-5 h-5 text-emerald-400" />
                <CardTitle className="text-lg">Recent Research</CardTitle>
              </div>
              <CardDescription>Past research queries and insights</CardDescription>
            </CardHeader>
            <CardContent>
              <ScrollArea className="h-[400px]">
                <div className="space-y-2">
                  {recentResearch.length === 0 ? (
                    <div className="text-center py-12 text-muted-foreground">
                      <RiChat3Line className="w-10 h-10 mx-auto mb-3 opacity-30" />
                      <p className="text-sm mb-3">No research sessions yet.</p>
                      <Button variant="outline" size="sm" onClick={onNavigateToResearch}>
                        Start Research
                      </Button>
                    </div>
                  ) : (
                    recentResearch.map((session) => {
                      const lastUserMsg = [...session.messages].reverse().find((m) => m.role === 'user')
                      const lastAssistantMsg = [...session.messages].reverse().find((m) => m.role === 'assistant')
                      const summary = lastAssistantMsg?.data?.query_summary ?? lastAssistantMsg?.content?.slice(0, 80) ?? ''
                      return (
                        <button
                          key={session.id}
                          onClick={onNavigateToResearch}
                          className="w-full text-left p-3 rounded-lg border border-border/50 hover:bg-secondary/50 transition-colors"
                        >
                          <p className="text-sm font-medium text-foreground truncate">{lastUserMsg?.content ?? session.title}</p>
                          <p className="text-xs text-muted-foreground mt-1 line-clamp-2">{summary}</p>
                          <p className="text-xs text-muted-foreground mt-1 font-mono">{formatTimestamp(session.createdAt)}</p>
                        </button>
                      )
                    })
                  )}
                </div>
              </ScrollArea>
            </CardContent>
          </Card>
        </div>
      </div>

      {/* Market Pulse Section */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <Card className="bg-card/80 backdrop-blur-md border-border/50 shadow-lg">
          <CardHeader className="pb-2">
            <div className="flex items-center gap-2">
              <RiStockLine className="w-4 h-4 text-emerald-400" />
              <CardTitle className="text-sm">Top F&O Movers</CardTitle>
            </div>
          </CardHeader>
          <CardContent className="space-y-2">
            {[
              { name: 'RELIANCE', change: '+2.8%', positive: true },
              { name: 'HDFC BANK', change: '-1.5%', positive: false },
              { name: 'INFY', change: '+1.2%', positive: true },
            ].map((item) => (
              <div key={item.name} className="flex items-center justify-between text-xs">
                <span className="font-mono text-foreground">{item.name}</span>
                <span className={cn('font-mono', item.positive ? 'text-emerald-400' : 'text-red-400')}>
                  {item.positive ? <RiArrowUpSFill className="inline w-3 h-3" /> : <RiArrowDownSFill className="inline w-3 h-3" />}
                  {item.change}
                </span>
              </div>
            ))}
          </CardContent>
        </Card>

        <Card className="bg-card/80 backdrop-blur-md border-border/50 shadow-lg">
          <CardHeader className="pb-2">
            <div className="flex items-center gap-2">
              <RiBarChartLine className="w-4 h-4 text-cyan-400" />
              <CardTitle className="text-sm">Unusual OI Activity</CardTitle>
            </div>
          </CardHeader>
          <CardContent className="space-y-2">
            {[
              { name: 'NIFTY 24500 CE', oi: '+42% OI build' },
              { name: 'BANKNIFTY 51000 PE', oi: '+38% OI build' },
              { name: 'NIFTY 24200 PE', oi: '-28% OI unwinding' },
            ].map((item) => (
              <div key={item.name} className="flex items-center justify-between text-xs">
                <span className="font-mono text-foreground">{item.name}</span>
                <span className="text-muted-foreground">{item.oi}</span>
              </div>
            ))}
          </CardContent>
        </Card>

        <Card className="bg-card/80 backdrop-blur-md border-border/50 shadow-lg">
          <CardHeader className="pb-2">
            <div className="flex items-center gap-2">
              <RiLineChartLine className="w-4 h-4 text-purple-400" />
              <CardTitle className="text-sm">Key Events</CardTitle>
            </div>
          </CardHeader>
          <CardContent className="space-y-2">
            {[
              { event: 'RBI MPC Minutes', date: '22 Feb' },
              { event: 'NIFTY Weekly Expiry', date: '27 Feb' },
              { event: 'US PCE Data', date: '28 Feb' },
            ].map((item) => (
              <div key={item.event} className="flex items-center justify-between text-xs">
                <span className="text-foreground">{item.event}</span>
                <Badge variant="outline" className="text-xs font-mono">{item.date}</Badge>
              </div>
            ))}
          </CardContent>
        </Card>
      </div>

      {/* Agent Status Section */}
      <Card className="bg-card/80 backdrop-blur-md border-border/50 shadow-lg">
        <CardHeader className="pb-2">
          <div className="flex items-center gap-2">
            <RiShieldCheckLine className="w-4 h-4 text-emerald-400" />
            <CardTitle className="text-sm">Agent Network Status</CardTitle>
          </div>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
            {AGENTS_INFO.map((agent) => (
              <div key={agent.id} className="flex items-center gap-2 p-2 rounded-lg bg-secondary/30">
                <div className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse flex-shrink-0" />
                <div className="min-w-0">
                  <p className="text-xs font-medium text-foreground truncate">{agent.name.split(' ').slice(0, 2).join(' ')}</p>
                  <p className="text-xs text-muted-foreground truncate">{agent.role.slice(0, 25)}</p>
                </div>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>
    </div>
  )
}

// ---------------------------------------------------------------------------
// Screen: Research Chat
// ---------------------------------------------------------------------------

function ResearchChatScreen({
  sampleMode,
  activeAgentId,
  setActiveAgentId,
}: {
  sampleMode: boolean
  activeAgentId: string | null
  setActiveAgentId: (id: string | null) => void
}) {
  const [sessions, setSessions] = useState<ChatSession[]>([])
  const [currentSessionId, setCurrentSessionId] = useState<string | null>(null)
  const [input, setInput] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [showHistory, setShowHistory] = useState(false)
  const messagesEndRef = useRef<HTMLDivElement>(null)

  // Load sessions from localStorage
  useEffect(() => {
    try {
      const stored = localStorage.getItem('fo-research-sessions')
      if (stored) {
        const parsed = JSON.parse(stored)
        if (Array.isArray(parsed)) {
          setSessions(parsed)
          if (parsed.length > 0) {
            setCurrentSessionId(parsed[0].id)
          }
        }
      }
    } catch { /* ignore */ }
  }, [])

  // Save sessions to localStorage
  const saveSessions = useCallback((updated: ChatSession[]) => {
    setSessions(updated)
    try {
      localStorage.setItem('fo-research-sessions', JSON.stringify(updated))
    } catch { /* ignore */ }
  }, [])

  const currentSession = sessions.find((s) => s.id === currentSessionId)
  const displayMessages = sampleMode && (!currentSession || currentSession.messages.length === 0) ? SAMPLE_RESEARCH : (currentSession?.messages ?? [])

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [displayMessages.length])

  const createNewSession = () => {
    const newSession: ChatSession = {
      id: generateId(),
      title: 'New Research',
      messages: [],
      createdAt: new Date().toISOString(),
    }
    const updated = [newSession, ...sessions]
    saveSessions(updated)
    setCurrentSessionId(newSession.id)
    setError(null)
  }

  const handleSendMessage = async () => {
    if (!input.trim() || loading) return

    let sessionId = currentSessionId
    let updatedSessions = [...sessions]

    if (!sessionId) {
      const newSession: ChatSession = {
        id: generateId(),
        title: input.trim().slice(0, 50),
        messages: [],
        createdAt: new Date().toISOString(),
      }
      updatedSessions = [newSession, ...updatedSessions]
      sessionId = newSession.id
      setCurrentSessionId(sessionId)
    }

    const userMessage: ChatMessage = {
      id: generateId(),
      role: 'user',
      content: input.trim(),
      timestamp: new Date().toISOString(),
    }

    updatedSessions = updatedSessions.map((s) =>
      s.id === sessionId
        ? { ...s, title: s.messages.length === 0 ? input.trim().slice(0, 50) : s.title, messages: [...s.messages, userMessage] }
        : s
    )
    saveSessions(updatedSessions)
    setInput('')
    setLoading(true)
    setError(null)
    setActiveAgentId(AGENT_IDS.COORDINATOR)

    try {
      const result = await callAIAgent(input.trim(), AGENT_IDS.COORDINATOR)
      if (result.success) {
        const data = result?.response?.result ?? {}
        const assistantMessage: ChatMessage = {
          id: generateId(),
          role: 'assistant',
          content: '',
          data: {
            query_summary: typeof data.query_summary === 'string' ? data.query_summary : '',
            events_impact: typeof data.events_impact === 'string' ? data.events_impact : '',
            greeks_snapshot: typeof data.greeks_snapshot === 'string' ? data.greeks_snapshot : '',
            pattern_analysis: typeof data.pattern_analysis === 'string' ? data.pattern_analysis : '',
            strategy_recommendations: typeof data.strategy_recommendations === 'string' ? data.strategy_recommendations : '',
            overall_assessment: typeof data.overall_assessment === 'string' ? data.overall_assessment : '',
            risk_warnings: typeof data.risk_warnings === 'string' ? data.risk_warnings : '',
          },
          timestamp: new Date().toISOString(),
        }
        const finalSessions = updatedSessions.map((s) =>
          s.id === sessionId ? { ...s, messages: [...s.messages, userMessage, assistantMessage].filter((m, i, arr) => arr.findIndex((a) => a.id === m.id) === i) } : s
        )
        saveSessions(finalSessions)
      } else {
        setError(result?.error ?? 'Failed to get response from the coordinator agent.')
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Network error')
    } finally {
      setLoading(false)
      setActiveAgentId(null)
    }
  }

  return (
    <div className="flex h-[calc(100vh-5rem)] gap-0">
      {/* Chat History Sidebar */}
      <div className={cn('border-r border-border/50 bg-card/50 transition-all duration-300 flex flex-col', showHistory ? 'w-64' : 'w-0 overflow-hidden')}>
        <div className="p-3 border-b border-border/50 flex items-center justify-between">
          <span className="text-sm font-semibold text-foreground">History</span>
          <Button variant="ghost" size="sm" onClick={createNewSession} className="h-7 w-7 p-0">
            <RiAddLine className="w-4 h-4" />
          </Button>
        </div>
        <ScrollArea className="flex-1">
          <div className="p-2 space-y-1">
            {sessions.map((session) => (
              <button
                key={session.id}
                onClick={() => { setCurrentSessionId(session.id); setError(null) }}
                className={cn('w-full text-left p-2 rounded-lg text-xs transition-colors truncate', session.id === currentSessionId ? 'bg-secondary text-foreground' : 'text-muted-foreground hover:bg-secondary/50')}
              >
                {session.title}
              </button>
            ))}
          </div>
        </ScrollArea>
      </div>

      {/* Main Chat Area */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Chat Header */}
        <div className="p-3 border-b border-border/50 flex items-center gap-2">
          <Button variant="ghost" size="sm" onClick={() => setShowHistory(!showHistory)} className="h-8 w-8 p-0">
            {showHistory ? <RiCloseLine className="w-4 h-4" /> : <RiMenuLine className="w-4 h-4" />}
          </Button>
          <RiChat3Line className="w-4 h-4 text-emerald-400" />
          <span className="text-sm font-semibold text-foreground">Research Chat</span>
          {activeAgentId && (
            <Badge variant="outline" className="ml-auto text-xs animate-pulse">
              <RiPulseLine className="w-3 h-3 mr-1" />
              Coordinator Active
            </Badge>
          )}
        </div>

        {/* Messages */}
        <ScrollArea className="flex-1 p-4">
          <div className="max-w-3xl mx-auto space-y-6">
            {displayMessages.length === 0 && !sampleMode && (
              <div className="text-center py-20 text-muted-foreground">
                <RiStockLine className="w-16 h-16 mx-auto mb-4 opacity-20" />
                <h3 className="text-lg font-semibold mb-2 text-foreground">F&O Research Assistant</h3>
                <p className="text-sm max-w-md mx-auto">Ask about any F&O instrument, options strategy, market events, or technical analysis. The coordinator will orchestrate multiple specialized agents for comprehensive insights.</p>
              </div>
            )}

            {displayMessages.map((msg) => (
              <div key={msg.id} className={cn('flex', msg.role === 'user' ? 'justify-end' : 'justify-start')}>
                {msg.role === 'user' ? (
                  <div className="max-w-[80%] bg-emerald-600/20 border border-emerald-500/30 rounded-2xl rounded-br-sm px-4 py-3">
                    <p className="text-sm text-foreground">{msg.content}</p>
                  </div>
                ) : (
                  <div className="max-w-[90%] w-full space-y-3">
                    {msg.data?.query_summary && (
                      <Card className="bg-card/80 backdrop-blur-md border-border/50">
                        <CardContent className="p-4">
                          <p className="text-sm text-foreground font-medium">{msg.data.query_summary}</p>
                        </CardContent>
                      </Card>
                    )}

                    <ResearchSection
                      title="Events Impact"
                      content={msg.data?.events_impact}
                      icon={<RiLineChartLine className="w-4 h-4 text-blue-400" />}
                      accentClass="bg-blue-500/10"
                    />
                    <ResearchSection
                      title="Greeks Snapshot"
                      content={msg.data?.greeks_snapshot}
                      icon={<RiBarChartLine className="w-4 h-4 text-purple-400" />}
                      accentClass="bg-purple-500/10"
                    />
                    <ResearchSection
                      title="Pattern Analysis"
                      content={msg.data?.pattern_analysis}
                      icon={<RiStockLine className="w-4 h-4 text-cyan-400" />}
                      accentClass="bg-cyan-500/10"
                    />
                    <ResearchSection
                      title="Strategy Recommendations"
                      content={msg.data?.strategy_recommendations}
                      icon={<RiShieldCheckLine className="w-4 h-4 text-emerald-400" />}
                      accentClass="bg-emerald-500/10"
                    />

                    {msg.data?.overall_assessment && (
                      <Card className="bg-emerald-500/5 border-emerald-500/20">
                        <CardContent className="p-4">
                          <div className="flex items-center gap-2 mb-2">
                            <RiShieldCheckLine className="w-4 h-4 text-emerald-400" />
                            <span className="text-sm font-semibold text-foreground">Overall Assessment</span>
                          </div>
                          {renderMarkdown(msg.data.overall_assessment)}
                        </CardContent>
                      </Card>
                    )}

                    {msg.data?.risk_warnings && (
                      <Card className="bg-red-500/5 border-red-500/20">
                        <CardContent className="p-4">
                          <div className="flex items-center gap-2 mb-2">
                            <RiAlarmWarningLine className="w-4 h-4 text-red-400" />
                            <span className="text-sm font-semibold text-red-400">Risk Warnings</span>
                          </div>
                          {renderMarkdown(msg.data.risk_warnings)}
                        </CardContent>
                      </Card>
                    )}

                    {msg.content && !msg.data && (
                      <Card className="bg-card/80 backdrop-blur-md border-border/50">
                        <CardContent className="p-4">
                          {renderMarkdown(msg.content)}
                        </CardContent>
                      </Card>
                    )}
                  </div>
                )}
              </div>
            ))}

            {loading && (
              <div className="flex justify-start">
                <Card className="bg-card/80 backdrop-blur-md border-border/50 max-w-[80%]">
                  <CardContent className="p-4">
                    <div className="flex items-center gap-3">
                      <div className="flex gap-1">
                        <div className="w-2 h-2 rounded-full bg-emerald-400 animate-bounce" />
                        <div className="w-2 h-2 rounded-full bg-emerald-400 animate-bounce" style={{ animationDelay: '0.15s' }} />
                        <div className="w-2 h-2 rounded-full bg-emerald-400 animate-bounce" style={{ animationDelay: '0.3s' }} />
                      </div>
                      <span className="text-xs text-muted-foreground">Orchestrating analysis across 5 specialized agents...</span>
                    </div>
                  </CardContent>
                </Card>
              </div>
            )}

            {error && (
              <Card className="bg-destructive/10 border-destructive/30 max-w-[80%]">
                <CardContent className="p-4">
                  <p className="text-sm text-red-400">{error}</p>
                </CardContent>
              </Card>
            )}

            <div ref={messagesEndRef} />
          </div>
        </ScrollArea>

        {/* Input Bar */}
        <div className="p-4 border-t border-border/50 bg-card/50">
          <div className="max-w-3xl mx-auto flex gap-2">
            <Input
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); handleSendMessage() } }}
              placeholder="Ask about any F&O instrument, strategy, or event..."
              className="flex-1 bg-secondary/50 border-border/50"
              disabled={loading}
            />
            <Button onClick={handleSendMessage} disabled={loading || !input.trim()} className="gap-2 bg-emerald-600 hover:bg-emerald-700 text-white">
              <RiSendPlaneFill className="w-4 h-4" />
              Research
            </Button>
          </div>
        </div>
      </div>
    </div>
  )
}

// ---------------------------------------------------------------------------
// Screen: Alert Configuration
// ---------------------------------------------------------------------------

function AlertConfigScreen() {
  const [conditions, setConditions] = useState<AlertCondition[]>([])
  const [form, setForm] = useState({ instrument: '', metric: '', operator: '>', value: '' })

  // Load from localStorage
  useEffect(() => {
    try {
      const stored = localStorage.getItem('fo-alert-conditions')
      if (stored) {
        const parsed = JSON.parse(stored)
        if (Array.isArray(parsed)) setConditions(parsed)
      }
    } catch { /* ignore */ }
  }, [])

  const saveConditions = (updated: AlertCondition[]) => {
    setConditions(updated)
    try {
      localStorage.setItem('fo-alert-conditions', JSON.stringify(updated))
    } catch { /* ignore */ }
  }

  const handleCreate = () => {
    if (!form.instrument || !form.metric || !form.value) return
    const newCondition: AlertCondition = {
      id: generateId(),
      instrument: form.instrument,
      metric: form.metric,
      operator: form.operator,
      value: parseFloat(form.value) || 0,
      enabled: true,
    }
    saveConditions([...conditions, newCondition])
    setForm({ instrument: '', metric: '', operator: '>', value: '' })
  }

  const toggleCondition = (id: string) => {
    saveConditions(conditions.map((c) => (c.id === id ? { ...c, enabled: !c.enabled } : c)))
  }

  const deleteCondition = (id: string) => {
    saveConditions(conditions.filter((c) => c.id !== id))
  }

  return (
    <div className="space-y-6 max-w-4xl mx-auto">
      {/* Create New Alert */}
      <Card className="bg-card/80 backdrop-blur-md border-border/50 shadow-lg">
        <CardHeader>
          <div className="flex items-center gap-2">
            <RiAddLine className="w-5 h-5 text-emerald-400" />
            <CardTitle className="text-lg">Create New Alert</CardTitle>
          </div>
          <CardDescription>Set up custom alert conditions for F&O instruments</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
            <div className="space-y-1.5">
              <Label className="text-xs">Instrument</Label>
              <Select value={form.instrument} onValueChange={(v) => setForm((prev) => ({ ...prev, instrument: v }))}>
                <SelectTrigger className="bg-secondary/50"><SelectValue placeholder="Select..." /></SelectTrigger>
                <SelectContent>
                  {['NIFTY', 'BANKNIFTY', 'RELIANCE', 'TCS', 'INFY', 'HDFC', 'ICICIBANK', 'SBIN', 'TATAMOTORS', 'ITC'].map((s) => (
                    <SelectItem key={s} value={s}>{s}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Metric</Label>
              <Select value={form.metric} onValueChange={(v) => setForm((prev) => ({ ...prev, metric: v }))}>
                <SelectTrigger className="bg-secondary/50"><SelectValue placeholder="Select..." /></SelectTrigger>
                <SelectContent>
                  {['PCR', 'IV Rank', 'OI Change%', 'Delta', 'Gamma', 'Theta', 'Vega', 'Price'].map((s) => (
                    <SelectItem key={s} value={s}>{s}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Operator</Label>
              <Select value={form.operator} onValueChange={(v) => setForm((prev) => ({ ...prev, operator: v }))}>
                <SelectTrigger className="bg-secondary/50"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {['>', '<', '>=', '<=', '=='].map((op) => (
                    <SelectItem key={op} value={op}>{op}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Value</Label>
              <Input
                type="number"
                value={form.value}
                onChange={(e) => setForm((prev) => ({ ...prev, value: e.target.value }))}
                placeholder="0.00"
                className="bg-secondary/50 font-mono"
              />
            </div>
            <div className="flex items-end">
              <Button onClick={handleCreate} disabled={!form.instrument || !form.metric || !form.value} className="w-full gap-1.5 bg-emerald-600 hover:bg-emerald-700 text-white">
                <RiAddLine className="w-4 h-4" />
                Create Alert
              </Button>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Active Alerts Table */}
      <Card className="bg-card/80 backdrop-blur-md border-border/50 shadow-lg">
        <CardHeader>
          <div className="flex items-center gap-2">
            <RiAlarmWarningLine className="w-5 h-5 text-yellow-400" />
            <CardTitle className="text-lg">Active Alert Conditions</CardTitle>
          </div>
          <CardDescription>{conditions.length} alert condition{conditions.length !== 1 ? 's' : ''} configured</CardDescription>
        </CardHeader>
        <CardContent>
          {conditions.length === 0 ? (
            <div className="text-center py-12 text-muted-foreground">
              <RiAlarmWarningLine className="w-10 h-10 mx-auto mb-3 opacity-30" />
              <p className="text-sm">No alert conditions configured yet. Create one above.</p>
            </div>
          ) : (
            <div className="space-y-2">
              <div className="grid grid-cols-12 gap-2 text-xs text-muted-foreground font-semibold px-3 py-2">
                <div className="col-span-3">Instrument</div>
                <div className="col-span-2">Metric</div>
                <div className="col-span-2">Condition</div>
                <div className="col-span-2">Value</div>
                <div className="col-span-1">Status</div>
                <div className="col-span-2 text-right">Actions</div>
              </div>
              <Separator />
              {conditions.map((cond) => (
                <div key={cond.id} className={cn('grid grid-cols-12 gap-2 items-center px-3 py-2.5 rounded-lg transition-colors', cond.enabled ? 'bg-secondary/20' : 'bg-secondary/5 opacity-60')}>
                  <div className="col-span-3 font-mono text-sm text-foreground">{cond.instrument}</div>
                  <div className="col-span-2 text-sm text-muted-foreground">{cond.metric}</div>
                  <div className="col-span-2 font-mono text-sm text-foreground">{cond.operator}</div>
                  <div className="col-span-2 font-mono text-sm text-foreground">{cond.value}</div>
                  <div className="col-span-1">
                    <Switch checked={cond.enabled} onCheckedChange={() => toggleCondition(cond.id)} />
                  </div>
                  <div className="col-span-2 flex justify-end">
                    <Button variant="ghost" size="sm" onClick={() => deleteCondition(cond.id)} className="h-7 w-7 p-0 text-muted-foreground hover:text-red-400">
                      <RiDeleteBinLine className="w-4 h-4" />
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  )
}

// ---------------------------------------------------------------------------
// Screen: Schedule Monitor
// ---------------------------------------------------------------------------

function ScheduleMonitorScreen() {
  const [schedule, setSchedule] = useState<Schedule | null>(null)
  const [logs, setLogs] = useState<ExecutionLog[]>([])
  const [loading, setLoading] = useState(true)
  const [actionLoading, setActionLoading] = useState(false)
  const [logsLoading, setLogsLoading] = useState(false)
  const [statusMessage, setStatusMessage] = useState<string | null>(null)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)

  const loadScheduleData = useCallback(async () => {
    setLoading(true)
    setErrorMessage(null)
    try {
      const result = await getSchedule(SCHEDULE_ID)
      if (result.success && result.schedule) {
        setSchedule(result.schedule)
      } else {
        // Fallback: try listing all schedules
        const listResult = await listSchedules()
        if (listResult.success && Array.isArray(listResult.schedules)) {
          const found = listResult.schedules.find((s) => s.id === SCHEDULE_ID)
          if (found) setSchedule(found)
          else if (listResult.schedules.length > 0) setSchedule(listResult.schedules[0])
          else setErrorMessage('No schedules found.')
        } else {
          setErrorMessage(listResult.error ?? 'Failed to load schedule.')
        }
      }
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Network error')
    } finally {
      setLoading(false)
    }
  }, [])

  const loadLogs = useCallback(async () => {
    setLogsLoading(true)
    try {
      const result = await getScheduleLogs(SCHEDULE_ID, { limit: 10 })
      if (result.success && Array.isArray(result.executions)) {
        setLogs(result.executions)
      }
    } catch { /* ignore */ }
    finally { setLogsLoading(false) }
  }, [])

  useEffect(() => {
    loadScheduleData()
    loadLogs()
  }, [loadScheduleData, loadLogs])

  const handleToggle = async () => {
    if (!schedule) return
    setActionLoading(true)
    setStatusMessage(null)
    setErrorMessage(null)
    try {
      const result = schedule.is_active
        ? await pauseSchedule(schedule.id)
        : await resumeSchedule(schedule.id)

      if (result.success) {
        setStatusMessage(schedule.is_active ? 'Schedule paused.' : 'Schedule resumed.')
      } else {
        setErrorMessage(result.error ?? 'Failed to toggle schedule.')
      }
      // Always refresh the schedule list to sync UI
      await loadScheduleData()
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Network error')
    } finally {
      setActionLoading(false)
    }
  }

  const handleTriggerNow = async () => {
    if (!schedule) return
    setActionLoading(true)
    setStatusMessage(null)
    setErrorMessage(null)
    try {
      const result = await triggerScheduleNow(schedule.id)
      if (result.success) {
        setStatusMessage('Schedule triggered. Check logs for results.')
      } else {
        setErrorMessage(result.error ?? 'Failed to trigger schedule.')
      }
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Network error')
    } finally {
      setActionLoading(false)
    }
  }

  return (
    <div className="space-y-6 max-w-4xl mx-auto">
      {/* Schedule Status Card */}
      <Card className="bg-card/80 backdrop-blur-md border-border/50 shadow-lg">
        <CardHeader>
          <div className="flex items-center gap-2">
            <RiTimerLine className="w-5 h-5 text-emerald-400" />
            <CardTitle className="text-lg">Alert Monitor Schedule</CardTitle>
          </div>
          <CardDescription>Automated alert scanning during market hours</CardDescription>
        </CardHeader>
        <CardContent>
          {loading ? (
            <div className="space-y-3">
              {[1, 2, 3].map((i) => (
                <div key={i} className="h-6 bg-muted/50 rounded animate-pulse" />
              ))}
            </div>
          ) : schedule ? (
            <div className="space-y-5">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                <div className="p-3 rounded-lg bg-secondary/30">
                  <p className="text-xs text-muted-foreground mb-1">Schedule ID</p>
                  <p className="font-mono text-xs text-foreground truncate">{schedule.id}</p>
                </div>
                <div className="p-3 rounded-lg bg-secondary/30">
                  <p className="text-xs text-muted-foreground mb-1">Cron Expression</p>
                  <p className="font-mono text-xs text-foreground">{schedule.cron_expression}</p>
                  <p className="text-xs text-emerald-400 mt-0.5">{schedule.cron_expression ? cronToHuman(schedule.cron_expression) : 'N/A'}</p>
                </div>
                <div className="p-3 rounded-lg bg-secondary/30">
                  <p className="text-xs text-muted-foreground mb-1">Timezone</p>
                  <p className="text-sm text-foreground">{schedule.timezone ?? 'Asia/Kolkata'}</p>
                </div>
                <div className="p-3 rounded-lg bg-secondary/30">
                  <p className="text-xs text-muted-foreground mb-1">Status</p>
                  <div className="flex items-center gap-2">
                    <div className={cn('w-2.5 h-2.5 rounded-full', schedule.is_active ? 'bg-emerald-400 animate-pulse' : 'bg-red-400')} />
                    <span className={cn('text-sm font-semibold', schedule.is_active ? 'text-emerald-400' : 'text-red-400')}>
                      {schedule.is_active ? 'Active' : 'Paused'}
                    </span>
                  </div>
                </div>
                <div className="p-3 rounded-lg bg-secondary/30">
                  <p className="text-xs text-muted-foreground mb-1">Next Run</p>
                  <p className="text-sm text-foreground font-mono">{formatTimestamp(schedule.next_run_time)}</p>
                </div>
                <div className="p-3 rounded-lg bg-secondary/30">
                  <p className="text-xs text-muted-foreground mb-1">Last Run</p>
                  <p className="text-sm text-foreground font-mono">{formatTimestamp(schedule.last_run_at)}</p>
                </div>
              </div>

              {/* Action Buttons */}
              <div className="flex items-center gap-3 flex-wrap">
                <Button onClick={handleToggle} disabled={actionLoading} variant={schedule.is_active ? 'destructive' : 'default'} className={cn('gap-2', !schedule.is_active && 'bg-emerald-600 hover:bg-emerald-700 text-white')}>
                  {schedule.is_active ? <RiPauseLine className="w-4 h-4" /> : <RiPlayLine className="w-4 h-4" />}
                  {actionLoading ? 'Processing...' : schedule.is_active ? 'Pause Schedule' : 'Resume Schedule'}
                </Button>
                <Button onClick={handleTriggerNow} disabled={actionLoading} variant="outline" className="gap-2">
                  <RiPlayLine className="w-4 h-4" />
                  Run Now
                </Button>
                <Button onClick={() => { loadScheduleData(); loadLogs() }} variant="outline" className="gap-2">
                  <RiRefreshLine className="w-4 h-4" />
                  Refresh
                </Button>
              </div>

              {statusMessage && (
                <div className="p-3 rounded-lg bg-emerald-500/10 border border-emerald-500/20 text-sm text-emerald-400">
                  {statusMessage}
                </div>
              )}
              {errorMessage && (
                <div className="p-3 rounded-lg bg-red-500/10 border border-red-500/20 text-sm text-red-400">
                  {errorMessage}
                </div>
              )}
            </div>
          ) : (
            <div className="text-center py-8 text-muted-foreground">
              <RiTimerLine className="w-10 h-10 mx-auto mb-3 opacity-30" />
              <p className="text-sm">{errorMessage ?? 'Schedule not found.'}</p>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Execution History */}
      <Card className="bg-card/80 backdrop-blur-md border-border/50 shadow-lg">
        <CardHeader>
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <RiBarChartLine className="w-5 h-5 text-cyan-400" />
              <CardTitle className="text-lg">Execution History</CardTitle>
            </div>
            <Button variant="outline" size="sm" onClick={loadLogs} disabled={logsLoading} className="gap-1.5 text-xs">
              <RiRefreshLine className={cn('w-3.5 h-3.5', logsLoading && 'animate-spin')} />
              Refresh
            </Button>
          </div>
          <CardDescription>Last 10 scheduled executions</CardDescription>
        </CardHeader>
        <CardContent>
          {logsLoading && logs.length === 0 ? (
            <div className="space-y-3">
              {[1, 2, 3].map((i) => (
                <div key={i} className="h-12 bg-muted/50 rounded animate-pulse" />
              ))}
            </div>
          ) : logs.length === 0 ? (
            <div className="text-center py-8 text-muted-foreground">
              <RiBarChartLine className="w-10 h-10 mx-auto mb-3 opacity-30" />
              <p className="text-sm">No execution logs found.</p>
            </div>
          ) : (
            <div className="space-y-1">
              <div className="grid grid-cols-12 gap-2 text-xs text-muted-foreground font-semibold px-3 py-2">
                <div className="col-span-4">Executed At</div>
                <div className="col-span-2">Status</div>
                <div className="col-span-2">Attempt</div>
                <div className="col-span-4">Response</div>
              </div>
              <Separator />
              {logs.map((log) => (
                <div key={log.id} className="grid grid-cols-12 gap-2 items-center px-3 py-2.5 rounded-lg hover:bg-secondary/20 transition-colors">
                  <div className="col-span-4 font-mono text-xs text-foreground">{formatTimestamp(log.executed_at)}</div>
                  <div className="col-span-2">
                    <Badge className={cn('text-xs', log.success ? 'bg-emerald-500/20 text-emerald-400 border-emerald-500/30' : 'bg-red-500/20 text-red-400 border-red-500/30')}>
                      {log.success ? 'Success' : 'Failed'}
                    </Badge>
                  </div>
                  <div className="col-span-2 text-xs text-muted-foreground font-mono">{log.attempt ?? 1}/{log.max_attempts ?? 3}</div>
                  <div className="col-span-4 text-xs text-muted-foreground truncate">
                    {log.error_message ? log.error_message : (log.response_output ? String(log.response_output).slice(0, 60) + '...' : 'OK')}
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  )
}

// ---------------------------------------------------------------------------
// Main Page Component
// ---------------------------------------------------------------------------

export default function Page() {
  const [currentScreen, setCurrentScreen] = useState<ScreenType>('dashboard')
  const [sidebarOpen, setSidebarOpen] = useState(true)
  const [sampleMode, setSampleMode] = useState(false)
  const [marketStatus, setMarketStatus] = useState<{ isOpen: boolean; label: string }>({ isOpen: false, label: 'CLOSED' })
  const [alerts, setAlerts] = useState<AlertItem[]>([])
  const [alertsLoading, setAlertsLoading] = useState(false)
  const [activeAgentId, setActiveAgentId] = useState<string | null>(null)
  const [sessions, setSessions] = useState<ChatSession[]>([])

  // Initialize market status
  useEffect(() => {
    setMarketStatus(getMarketStatus())
    const interval = setInterval(() => setMarketStatus(getMarketStatus()), 60000)
    return () => clearInterval(interval)
  }, [])

  // Load sessions for recent research display
  useEffect(() => {
    try {
      const stored = localStorage.getItem('fo-research-sessions')
      if (stored) {
        const parsed = JSON.parse(stored)
        if (Array.isArray(parsed)) setSessions(parsed)
      }
    } catch { /* ignore */ }
  }, [currentScreen])

  const handleRefreshAlerts = async () => {
    setAlertsLoading(true)
    setActiveAgentId(AGENT_IDS.ALERT_MONITOR)
    try {
      const result = await callAIAgent('Run alert scan now', AGENT_IDS.ALERT_MONITOR)
      if (result.success) {
        const data = result?.response?.result ?? {}
        const parsedAlerts = safeParseField(data?.alerts)
        const alertList = Array.isArray(parsedAlerts) ? parsedAlerts : []
        setAlerts(alertList)
      }
    } catch { /* ignore */ }
    finally {
      setAlertsLoading(false)
      setActiveAgentId(null)
    }
  }

  const navItems: { id: ScreenType; label: string; icon: React.ReactNode }[] = [
    { id: 'dashboard', label: 'Dashboard', icon: <RiDashboardLine className="w-5 h-5" /> },
    { id: 'research', label: 'Research Chat', icon: <RiChat3Line className="w-5 h-5" /> },
    { id: 'alerts', label: 'Alerts', icon: <RiAlarmWarningLine className="w-5 h-5" /> },
    { id: 'schedule', label: 'Schedule Monitor', icon: <RiTimerLine className="w-5 h-5" /> },
  ]

  return (
    <PageErrorBoundary>
      <TooltipProvider>
        <div className="min-h-screen bg-background text-foreground font-sans flex">
          {/* Sidebar */}
          <aside className={cn('fixed top-0 left-0 z-40 h-screen border-r border-border/50 bg-card/95 backdrop-blur-md transition-all duration-300 flex flex-col', sidebarOpen ? 'w-56' : 'w-16')}>
            {/* Sidebar Header */}
            <div className="p-4 border-b border-border/50 flex items-center gap-2">
              <button onClick={() => setSidebarOpen(!sidebarOpen)} className="p-1 rounded-lg hover:bg-secondary/50 transition-colors flex-shrink-0">
                {sidebarOpen ? <RiCloseLine className="w-5 h-5 text-muted-foreground" /> : <RiMenuLine className="w-5 h-5 text-muted-foreground" />}
              </button>
              {sidebarOpen && (
                <div className="flex items-center gap-2 min-w-0">
                  <RiStockLine className="w-5 h-5 text-emerald-400 flex-shrink-0" />
                  <span className="text-sm font-bold text-foreground truncate">F&O Intel</span>
                </div>
              )}
            </div>

            {/* Nav Items */}
            <nav className="flex-1 p-2 space-y-1">
              {navItems.map((item) => (
                <Tooltip key={item.id}>
                  <TooltipTrigger asChild>
                    <button
                      onClick={() => setCurrentScreen(item.id)}
                      className={cn(
                        'w-full flex items-center gap-3 px-3 py-2.5 rounded-lg transition-all duration-200 text-sm',
                        currentScreen === item.id
                          ? 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/20'
                          : 'text-muted-foreground hover:text-foreground hover:bg-secondary/50'
                      )}
                    >
                      <span className="flex-shrink-0">{item.icon}</span>
                      {sidebarOpen && <span className="truncate">{item.label}</span>}
                    </button>
                  </TooltipTrigger>
                  {!sidebarOpen && (
                    <TooltipContent side="right">
                      <p>{item.label}</p>
                    </TooltipContent>
                  )}
                </Tooltip>
              ))}
            </nav>

            {/* Sidebar Footer */}
            {sidebarOpen && (
              <div className="p-3 border-t border-border/50">
                <div className="flex items-center justify-between">
                  <Label htmlFor="sample-toggle" className="text-xs text-muted-foreground cursor-pointer">Sample Data</Label>
                  <Switch id="sample-toggle" checked={sampleMode} onCheckedChange={setSampleMode} />
                </div>
              </div>
            )}
          </aside>

          {/* Main Content */}
          <div className={cn('flex-1 flex flex-col min-h-screen transition-all duration-300', sidebarOpen ? 'ml-56' : 'ml-16')}>
            {/* Top Header */}
            <header className="h-14 border-b border-border/50 bg-card/80 backdrop-blur-md flex items-center justify-between px-6 sticky top-0 z-30">
              <div className="flex items-center gap-3">
                <h1 className="text-base font-bold text-foreground">F&O Market Intelligence</h1>
                <Separator orientation="vertical" className="h-5" />
                <div className="flex items-center gap-1.5">
                  <div className={cn('w-2 h-2 rounded-full', marketStatus.isOpen ? 'bg-emerald-400 animate-pulse' : 'bg-red-400')} />
                  <span className={cn('text-xs font-mono font-semibold', marketStatus.isOpen ? 'text-emerald-400' : 'text-red-400')}>
                    {marketStatus.label}
                  </span>
                </div>
              </div>
              <div className="flex items-center gap-2">
                {activeAgentId && (
                  <Badge variant="outline" className="text-xs animate-pulse gap-1">
                    <RiPulseLine className="w-3 h-3" />
                    Processing
                  </Badge>
                )}
                <Tooltip>
                  <TooltipTrigger asChild>
                    <button className="p-2 rounded-lg hover:bg-secondary/50 transition-colors relative">
                      <RiNotification3Line className="w-5 h-5 text-muted-foreground" />
                      {alerts.length > 0 && (
                        <span className="absolute top-1 right-1 w-2 h-2 rounded-full bg-red-400" />
                      )}
                    </button>
                  </TooltipTrigger>
                  <TooltipContent>
                    <p>{alerts.length > 0 ? `${alerts.length} active alert(s)` : 'No alerts'}</p>
                  </TooltipContent>
                </Tooltip>
              </div>
            </header>

            {/* Screen Content */}
            <main className={cn('flex-1', currentScreen === 'research' ? '' : 'p-6 overflow-y-auto')}>
              {currentScreen === 'dashboard' && (
                <DashboardScreen
                  alerts={alerts}
                  alertsLoading={alertsLoading}
                  onRefreshAlerts={handleRefreshAlerts}
                  recentResearch={sessions}
                  onNavigateToResearch={() => setCurrentScreen('research')}
                  sampleMode={sampleMode}
                />
              )}
              {currentScreen === 'research' && (
                <ResearchChatScreen
                  sampleMode={sampleMode}
                  activeAgentId={activeAgentId}
                  setActiveAgentId={setActiveAgentId}
                />
              )}
              {currentScreen === 'alerts' && <AlertConfigScreen />}
              {currentScreen === 'schedule' && <ScheduleMonitorScreen />}
            </main>
          </div>
        </div>
      </TooltipProvider>
    </PageErrorBoundary>
  )
}
