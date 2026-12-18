import { BarChart, LineChart, PieChart } from 'echarts/charts';
import { AriaComponent, GridComponent, TooltipComponent } from 'echarts/components';

/** Отдельно от ядра, чтобы ни один ленивый чанк ECharts не превышал бюджет anyScript. */
export const CHART_PARTS = [BarChart, LineChart, PieChart, AriaComponent, GridComponent, TooltipComponent];
