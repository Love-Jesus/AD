declare module 'nextstepjs' {
  export type NextStepPlacement =
    | 'top'
    | 'top-start'
    | 'top-end'
    | 'right'
    | 'right-start'
    | 'right-end'
    | 'bottom'
    | 'bottom-start'
    | 'bottom-end'
    | 'left'
    | 'left-start'
    | 'left-end';

  export type NextStep = {
    element: string;
    title?: string;
    content: string;
    placement?: NextStepPlacement;
  };

  export type NextStepOptions = {
    steps: NextStep[];
    showSkip?: boolean;
    onNext?: () => void;
    onComplete?: () => void;
    onSkip?: () => void;
  };

  export function nextStep(options: NextStepOptions): any;
  const defaultExport: typeof nextStep;
  export default defaultExport;
}
