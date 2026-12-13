import { useCurrency } from '../../hooks/useCurrency';
import { formatCurrency } from '../../utils/currency';
import React, { useMemo, memo } from 'react';
import {
  LineChart,
  Line,
  BarChart,
  Bar,
  PieChart,
  Pie,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ResponsiveContainer,
  Cell,
} from 'recharts';
import { Box, Typography, Paper, useTheme, useMediaQuery } from '@mui/material';
import { useTranslation } from 'react-i18next';

/**
 * Composant universel pour afficher des graphiques Recharts
 * Supporte: line, bar, pie, area
 *
 * Sensible au thème (dark/light) : avant, fonds/axes/grille étaient codés en
 * dur en blanc/gris clair, ce qui produisait une carte blanche criarde en
 * thème sombre — le défaut visuel le plus visible de l'interface IA.
 */
const ISO_DATE_RE = /^\d{4}-\d{2}(-\d{2})?$/;

const ChartRenderer = ({ chartType, chartTitle, chartData, chartConfig, height = 300, bare = false }) => {
  const { t, i18n } = useTranslation(['aiChat', 'common']);
  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down('sm'));
  const { currency } = useCurrency();
  const lng = i18n.language || 'fr';
  const config = chartConfig || {};
  // Une seule couleur d'accent (bleu primaire), puis des gris/bleus sobres.
  const SERIES = [theme.palette.primary.main, '#94a3b8', '#1e3a8a', '#93c5fd'];

  // Dates ISO renvoyées par le backend (« 2026-08-01 ») -> « août 26 » selon la langue.
  const formatXTick = (value) => {
    if (typeof value === 'string' && ISO_DATE_RE.test(value)) {
      const d = new Date(value.length === 7 ? `${value}-01` : value);
      if (!Number.isNaN(d.getTime())) {
        return d.toLocaleDateString(lng, value.length === 7 || value.endsWith('-01')
          ? { month: 'short', year: '2-digit' }
          : { day: 'numeric', month: 'short' });
      }
    }
    return value;
  };

  const axisColor = theme.palette.text.secondary;
  const gridColor = theme.palette.divider;
  const paperBg = theme.palette.background.paper;
  const borderColor = theme.palette.divider;

  // Tooltip personnalisé avec style Material-UI (adapté au thème courant)
  const CustomTooltip = ({ active, payload, label }) => {
    if (active && payload && payload.length) {
      return (
        <Paper
          elevation={3}
          sx={{
            p: 1.5,
            backgroundColor: paperBg,
            border: '1px solid',
            borderColor,
          }}
        >
          {label && (
            <Typography variant="body2" sx={{ fontWeight: 600, mb: 0.5, color: 'text.primary' }}>
              {formatXTick(label)}
            </Typography>
          )}
          {payload.map((entry, index) => (
            <Typography
              key={index}
              variant="caption"
              sx={{
                display: 'block',
                color: entry.color,
                fontSize: '0.75rem',
              }}
            >
              {entry.name}: {formatValue(entry.value, entry.dataKey)}
            </Typography>
          ))}
        </Paper>
      );
    }
    return null;
  };

  // Formateur de valeurs avec localisation française
  const formatValue = (value, dataKey) => {
    if (value === null || value === undefined) return 'N/A';

    // Si c'est un montant monétaire (revenue, expenses, total, etc.)
    if (
      dataKey &&
      (dataKey.includes('revenue') ||
        dataKey.includes('total') ||
        dataKey.includes('amount') ||
        dataKey.includes('expenses'))
    ) {
      return formatCurrency(value, currency);
    }

    // Si c'est un nombre
    if (typeof value === 'number') {
      return new Intl.NumberFormat(lng).format(value);
    }

    return value;
  };

  // Formateur pour les axes
  const formatAxisTick = (value) => {
    if (typeof value === 'number' && Math.abs(value) >= 1000) {
      // maximumFractionDigits : 10 500 -> « 10,5 k » (et non « 11 k », trompeur sur un axe).
      return new Intl.NumberFormat(lng, {
        notation: 'compact',
        compactDisplay: 'short',
        maximumFractionDigits: 1,
      }).format(value);
    }
    return value;
  };

  // Rendu d'un graphique en ligne
  const renderLineChart = () => {
    const { xAxis, lines = [] } = config;

    return (
      <LineChart data={chartData} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
        <CartesianGrid strokeDasharray="3 3" stroke={gridColor} />
        <XAxis
          dataKey={xAxis}
          tick={{ fontSize: 11, fill: axisColor }}
          stroke={axisColor}
          tickFormatter={formatXTick}
          minTickGap={8}
        />
        <YAxis
          tick={{ fontSize: 11, fill: axisColor }}
          stroke={axisColor}
          tickFormatter={formatAxisTick}
          width={44}
        />
        <Tooltip content={<CustomTooltip />} />
        {lines.length > 1 && (
          <Legend
            wrapperStyle={{ fontSize: '12px', color: theme.palette.text.primary }}
            iconType="line"
          />
        )}
        {lines.map((lineConfig, index) => (
          <Line
            key={index}
            type={lineConfig.type || 'monotone'}
            dataKey={lineConfig.dataKey}
            stroke={SERIES[index % SERIES.length]}
            name={lineConfig.name}
            strokeWidth={2}
            dot={{ r: 3 }}
            activeDot={{ r: 5 }}
          />
        ))}
      </LineChart>
    );
  };

  // Rendu d'un graphique en barres
  const renderBarChart = () => {
    const { xAxis, bars = [] } = config;

    return (
      <BarChart data={chartData} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
        <CartesianGrid strokeDasharray="3 3" stroke={gridColor} />
        <XAxis
          dataKey={xAxis}
          tick={{ fontSize: 11, fill: axisColor }}
          stroke={axisColor}
          tickFormatter={formatXTick}
          minTickGap={8}
        />
        <YAxis
          tick={{ fontSize: 11, fill: axisColor }}
          stroke={axisColor}
          tickFormatter={formatAxisTick}
          width={44}
        />
        <Tooltip content={<CustomTooltip />} />
        {bars.length > 1 && (
          <Legend
            wrapperStyle={{ fontSize: '12px', color: theme.palette.text.primary }}
            iconType="square"
          />
        )}
        {bars.map((barConfig, index) => (
          <Bar
            key={index}
            dataKey={barConfig.dataKey}
            fill={SERIES[index % SERIES.length]}
            name={barConfig.name}
            radius={[4, 4, 0, 0]}
          />
        ))}
      </BarChart>
    );
  };

  // Rendu d'un graphique camembert
  const renderPieChart = () => {
    const { dataKey, nameKey } = config;

    // Tooltip personnalisé pour le pie chart
    const PieTooltip = ({ active, payload }) => {
      if (active && payload && payload.length) {
        const data = payload[0];
        return (
          <Paper
            elevation={3}
            sx={{
              p: 1.5,
              backgroundColor: paperBg,
              border: '1px solid',
              borderColor,
            }}
          >
            <Typography variant="body2" sx={{ fontWeight: 600, mb: 0.5, color: 'text.primary' }}>
              {data.name}
            </Typography>
            <Typography variant="caption" sx={{ fontSize: '0.75rem', color: 'text.secondary' }}>
              {formatValue(data.value, 'total')}
            </Typography>
          </Paper>
        );
      }
      return null;
    };

    // Sur mobile, les labels externes (nom + valeur à côté de chaque part)
    // débordent et se chevauchent sur un écran étroit. On les retire au
    // profit d'une légende classique sous le graphique.
    return (
      <PieChart>
        <Pie
          data={chartData}
          dataKey={dataKey}
          nameKey={nameKey}
          cx="50%"
          cy="50%"
          outerRadius={Math.max(50, Math.min(isMobile ? 80 : 100, height / 2 - 30))}
          label={isMobile ? false : (entry) => `${entry[nameKey]}: ${formatValue(entry[dataKey], 'total')}`}
          labelLine={isMobile ? false : { stroke: axisColor, strokeWidth: 1 }}
        >
          {chartData.map((entry, index) => (
            <Cell key={`cell-${index}`} fill={entry.fill} />
          ))}
        </Pie>
        <Tooltip content={<PieTooltip />} />
        {isMobile && (
          <Legend
            verticalAlign="bottom"
            wrapperStyle={{ fontSize: '12px', color: theme.palette.text.primary }}
          />
        )}
      </PieChart>
    );
  };

  // Rendu d'un graphique en aire
  const renderAreaChart = () => {
    const { xAxis, areas = [] } = config;

    return (
      <AreaChart data={chartData} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
        <CartesianGrid strokeDasharray="3 3" stroke={gridColor} />
        <XAxis
          dataKey={xAxis}
          tick={{ fontSize: 11, fill: axisColor }}
          stroke={axisColor}
          tickFormatter={formatXTick}
          minTickGap={8}
        />
        <YAxis
          tick={{ fontSize: 11, fill: axisColor }}
          stroke={axisColor}
          tickFormatter={formatAxisTick}
          width={44}
        />
        <Tooltip content={<CustomTooltip />} />
        {areas.length > 1 && (
          <Legend
            wrapperStyle={{ fontSize: '12px', color: theme.palette.text.primary }}
            iconType="square"
          />
        )}
        {areas.map((areaConfig, index) => (
          <Area
            key={index}
            type={areaConfig.type || 'monotone'}
            dataKey={areaConfig.dataKey}
            fill={SERIES[index % SERIES.length]}
            stroke={SERIES[index % SERIES.length]}
            name={areaConfig.name}
            fillOpacity={0.15}
          />
        ))}
      </AreaChart>
    );
  };

  // Router vers le bon type de graphique - Mémorisé pour éviter les re-renders
  const memoizedChart = useMemo(() => {
    if (!chartData || chartData.length === 0) {
      return (
        <Box
          sx={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            height,
          }}
        >
          <Typography variant="body2" color="text.secondary">
            {t('aiChat:chartRenderer.noData')}
          </Typography>
        </Box>
      );
    }

    switch (chartType) {
      case 'line':
        return renderLineChart();
      case 'bar':
        return renderBarChart();
      case 'pie':
        return renderPieChart();
      case 'area':
        return renderAreaChart();
      default:
        return (
          <Box
            sx={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              height: 300,
            }}
          >
            <Typography variant="body2" color="error">
              {t('aiChat:chartRenderer.unsupportedType', { type: chartType })}
            </Typography>
          </Box>
        );
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chartType, chartData, chartConfig, theme.palette.mode, isMobile, i18n.language, currency, height]);

  return (
    <Box
      sx={bare ? { height: '100%' } : {
        backgroundColor: 'background.paper',
        p: 2,
        borderRadius: 1.5,
        border: 1,
        borderColor: 'divider',
      }}
    >
      {chartTitle && (
        <Typography
          variant="subtitle2"
          sx={{
            fontWeight: 600,
            mb: 2,
            color: 'text.primary',
          }}
        >
          {chartTitle}
        </Typography>
      )}
      <ResponsiveContainer width="100%" height={height}>
        {memoizedChart}
      </ResponsiveContainer>
    </Box>
  );
};

// Mémorise le composant pour éviter les re-renders inutiles
export default memo(ChartRenderer, (prevProps, nextProps) => {
  // Ne re-render que si les données changent réellement
  return (
    prevProps.chartType === nextProps.chartType &&
    prevProps.chartTitle === nextProps.chartTitle &&
    prevProps.height === nextProps.height &&
    prevProps.bare === nextProps.bare &&
    JSON.stringify(prevProps.chartData) === JSON.stringify(nextProps.chartData) &&
    JSON.stringify(prevProps.chartConfig) === JSON.stringify(nextProps.chartConfig)
  );
});
