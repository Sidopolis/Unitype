import { Check } from "lucide-react";

/**
 * Anitype adaptation of the accessible stepper pattern by Sudharshan Pani.
 * Source: https://github.com/SudharshanPaniDev/flowpane
 * Licensed under MIT; see ./licenses/flowpane-stepper-MIT.txt.
 */
export function BookingStepper({
  steps,
  currentStep,
  onStepClick,
  disabled = false,
}: {
  steps: readonly { id: string; label: string }[];
  currentStep: number;
  onStepClick: (index: number) => void;
  disabled?: boolean;
}) {
  return (
    <ol className="booking-progress" aria-label="Booking progress">
      {steps.map((step, index) => {
        const status = index < currentStep ? "complete" : index === currentStep ? "current" : "upcoming";
        const content = (
          <>
            <span className="booking-step-marker" aria-hidden="true">
              {status === "complete" ? <Check size={12} /> : index + 1}
            </span>
            <span className="booking-step-label">
              {step.label}
              <span className="visually-hidden">{`, step ${index + 1} of ${steps.length}, ${status === "complete" ? "Completed" : status === "current" ? "Current step" : "Not started"}`}</span>
            </span>
          </>
        );

        return (
          <li key={step.id} className="booking-progress-step" data-status={status} aria-current={status === "current" ? "step" : undefined}>
            {status === "complete" ? (
              <button type="button" className="booking-step-inner" disabled={disabled} onClick={() => onStepClick(index)}>
                {content}
              </button>
            ) : (
              <div className="booking-step-inner">{content}</div>
            )}
          </li>
        );
      })}
    </ol>
  );
}
