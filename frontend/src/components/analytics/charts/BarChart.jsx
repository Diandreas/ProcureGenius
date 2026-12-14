import React from 'react';
import { Box, Typography } from '@mui/material';
import {
  BarChart as RechartsBarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer
} from 'recharts';
import { formatAxisDate, formatTooltipDate } from '../../../utils/chartFormat';

const SERIES_NAMES = { count: 'Nombre', revenue: "Chiffre d'affaires", total: 'Total', amount: 'Montant' };

const BarChart = ({ data, dataKey, seriesName, xAxisKey = 'name', title, color = '#2563eb', height = 300 }) => {
  if (!data || data.length === 0) {
    return (
      <Box sx={{ textAlign: 'center', py: 4 }}>
        <Typography variant="body2" color="text.secondary">
          Aucune donnée disponible
        </Typography>
      </Box>
    );
  }

  return (
    <Box>
      {title && (
        <Typography variant="h6" mb={2} fontWeight="600">
          {title}
        </Typography>
      )}
      <ResponsiveContainer width="100%" height={height}>
        <RechartsBarChart data={data}>
          <CartesianGrid strokeDasharray="3 3" />
          <XAxis dataKey={xAxisKey} tickFormatter={formatAxisDate} />
          <YAxis />
          <Tooltip labelFormatter={formatTooltipDate} />
          <Bar dataKey={dataKey} name={seriesName || SERIES_NAMES[dataKey] || dataKey} fill={color} />
        </RechartsBarChart>
      </ResponsiveContainer>
    </Box>
  );
};

export default BarChart;
