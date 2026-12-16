import { useId } from 'react';
import { Activity } from 'lucide-react';
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Empty, formatDate, latency, percentage } from './ui.jsx';

const hourLabel = new Intl.DateTimeFormat(undefined, { hour: 'numeric' });
const dayLabel = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', timeZone: 'UTC' });

export function HistoryChart({ series, range, metric = 'latency' }) {
  const gradient = useId().replace(/[^\w-]/g, '');
  const isUptime = metric === 'uptime';
  const field = isUptime ? 'uptimePercent' : 'averageLatencyMs';
  const unitFormat = isUptime ? percentage : latency;
  const color = isUptime ? '#138963' : '#5146de';
  if (!series.some((point) => point[field] != null)) {
    return <Empty icon={Activity} title={isUptime ? 'No checks in this range' : 'No successful checks in this range'}
      description="Measurements appear after the worker records its next checks." />;
  }

  const onlyOne = series.filter((point) => point[field] != null).length === 1;
  return (
    <div className="chart" aria-label={isUptime ? 'Uptime history chart' : 'Response time history chart'}>
      <ResponsiveContainer width="100%" height="100%" minWidth={0}>
        <AreaChart data={series} margin={{ left: 3, right: 18, top: 12, bottom: 6 }}>
          <defs>
            <linearGradient id={gradient} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={color} stopOpacity={0.21} />
              <stop offset="100%" stopColor={color} stopOpacity={0.015} />
            </linearGradient>
          </defs>
          <CartesianGrid stroke="#e8edf4" vertical={false} strokeDasharray="4 4" />
          <XAxis dataKey="time" axisLine={false} tickLine={false} minTickGap={36} tickMargin={10}
            tick={{ fontSize: 11, fill: '#64748b' }}
            tickFormatter={(value) => (range === '24h' ? hourLabel : dayLabel).format(new Date(value))} />
          <YAxis width={54} axisLine={false} tickLine={false} tick={{ fontSize: 11, fill: '#64748b' }}
            domain={isUptime ? [0, 100] : [0, 'auto']} tickFormatter={unitFormat} />
          <Tooltip
            cursor={{ stroke: '#a6a0f1', strokeDasharray: '3 3' }}
            labelFormatter={formatDate}
            formatter={(value) => [unitFormat(value), isUptime ? 'Uptime' : 'Avg. latency']}
            contentStyle={{ border: '1px solid #e2e8f0', borderRadius: 10, fontSize: 12 }}
          />
          <Area dataKey={field} type="monotone" stroke={color} fill={'url(#' + gradient + ')'}
            strokeWidth={2.4} connectNulls={false} isAnimationActive={false}
            dot={onlyOne ? { r: 4, strokeWidth: 0, fill: color } : false} activeDot={{ r: 5 }} />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}

export function Availability({ checks }) {
  if (!checks.length) return <Empty title="No recorded checks" description="Availability will appear here after the first check." />;
  return (
    <div className="availability">
      <div className="availability-bars" role="list" aria-label="Health checks from oldest to newest">
        {checks.map(({ _id, checkedAt, success }) => {
          const label = formatDate(checkedAt) + ' · ' + (success ? 'Passed' : 'Failed');
          return <div role="listitem" aria-label={label} title={label} key={_id}
            className={success ? 'availability-up' : 'availability-down'} />;
        })}
      </div>
      <div className="availability-caption"><span>{formatDate(checks[0].checkedAt)}</span><span>Latest · {formatDate(checks.at(-1).checkedAt)}</span></div>
    </div>
  );
}
