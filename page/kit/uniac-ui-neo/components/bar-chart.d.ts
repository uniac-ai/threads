export type ChartPoint = {
    key: string;
    label: string;
    value: number;
};
export type BarChartProps = {
    points: ChartPoint[];
    format: (value: number) => string;
    axisFormat?: (value: number) => string;
    max?: number;
    tickEvery?: number;
    height?: number;
    className?: string;
};
export declare function BarChart({ points, format, axisFormat, max: pinnedMax, tickEvery, height, className, }: BarChartProps): import("react/jsx-runtime").JSX.Element;
