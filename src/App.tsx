import { useEffect, useMemo, useState } from 'react';
import { SCREENS, transitionAfter, type Answers, type AnswerValue } from './survey/spec';
import { missingRequired, setAnswer } from './survey/logic';
import { isValidName } from './survey/respondent';
import { config } from './config';
import { buildPayload, newResponseId, type ResponsePayload } from './survey/payload';
import { clearDraft, loadDraft, saveDraft, wipeTestLeftovers } from './survey/storage';
import { delivery } from './survey/deliveryInstance';
import { useSubmission } from './survey/useSubmission';
import Intro from './components/Intro';
import QuestionScreen from './components/QuestionScreen';
import Review from './components/Review';
import TransitionScreen from './components/TransitionScreen';
import Thanks from './components/Thanks';
import ConfigError from './components/ConfigError';

type Stage = 'intro' | 'survey' | 'transition' | 'review' | 'thanks';

export default function App() {
  // A misconfigured build must never collect anything: show a neutral notice and stop.
  if (config.error) return <ConfigError />;
  return <Survey />;
}

function Survey() {
  const [liveGate, setLiveGate] = useState(() => config.isLive && loadDraft() !== null);
  // Restore an unfinished draft (if any) but always land on the intro screen.
  const draft = useMemo(() => loadDraft(), []);
  const lastIndex = SCREENS.length - 1;

  const [stage, setStage] = useState<Stage>('intro');
  const [resumeStage, setResumeStage] = useState<'survey' | 'review'>(draft?.stage ?? 'survey');
  const [index, setIndex] = useState(() => Math.min(Math.max(draft?.index ?? 0, 0), lastIndex));
  const [answers, setAnswers] = useState<Answers>(draft?.answers ?? {});
  const [responseId, setResponseId] = useState(draft?.responseId ?? newResponseId());
  const [startedAt, setStartedAt] = useState(draft?.startedAt ?? new Date().toISOString());
  const [respondentName, setRespondentName] = useState(draft?.respondentName ?? '');
  const [fromReview, setFromReview] = useState(false);
  const [showErrors, setShowErrors] = useState(false);
  const [submitted, setSubmitted] = useState<ResponsePayload | null>(null);

  // On start-up (and whenever the network returns) quietly deliver anything left over from an
  // earlier visit. Live mode also wipes leftovers from test sessions.
  useEffect(() => {
    if (config.isLive) wipeTestLeftovers();
    void delivery.flush();
    const onOnline = () => void delivery.flush();
    window.addEventListener('online', onOnline);
    return () => window.removeEventListener('online', onOnline);
  }, []);

  // When the on-screen keyboard opens, keep the focused text field in view.
  useEffect(() => {
    const onFocusIn = (e: FocusEvent) => {
      const el = e.target;
      if (el instanceof HTMLTextAreaElement || (el instanceof HTMLInputElement && el.type === 'text')) {
        window.setTimeout(() => el.scrollIntoView({ block: 'center' }), 300);
      }
    };
    document.addEventListener('focusin', onFocusIn);
    return () => document.removeEventListener('focusin', onFocusIn);
  }, []);

  const submission = useSubmission({
    delivery,
    // The response is safely queued on this device: the draft is no longer needed.
    onQueued: () => clearDraft(),
    onRecorded: (payload) => {
      clearDraft();
      if (config.isLive) {
        // Shared-device safety: nothing of this respondent stays in memory once it is recorded.
        resetAll();
        setSubmitted(null);
      } else {
        setSubmitted(payload);
      }
      setStage('thanks');
    },
  });

  const hasProgress = Object.keys(answers).length > 0 || index > 0 || resumeStage === 'review';

  // Autosave an in-progress draft so an accidental refresh doesn't lose answers.
  useEffect(() => {
    // Never re-save a draft while the response is being delivered.
    if ((stage === 'survey' || stage === 'transition' || stage === 'review') && !submission.locked) {
      saveDraft({
        answers,
        index,
        stage: stage === 'review' ? 'review' : 'survey',
        responseId,
        startedAt,
        respondentName,
      });
    }
  }, [stage, answers, index, responseId, startedAt, respondentName, submission.locked]);

  const preview = useMemo(
    () => buildPayload(answers, { mode: config.mode, responseId, respondentName, startedAt, submittedAt: null }),
    [answers, responseId, respondentName, startedAt],
  );

  const screen = SCREENS[index];
  const missing = stage === 'survey' && showErrors ? missingRequired(screen, answers).map((f) => f.id) : [];

  function resetAll() {
    clearDraft();
    setAnswers({});
    setRespondentName('');
    setIndex(0);
    setResumeStage('survey');
    setFromReview(false);
    setShowErrors(false);
    setSubmitted(null);
    setResponseId(newResponseId());
    setStartedAt(new Date().toISOString());
  }

  function reset() {
    resetAll();
  }

  function goToSurvey() {
    if (!isValidName(respondentName)) return;
    setStartedAt((s) => (hasProgress ? s : new Date().toISOString()));
    setShowErrors(false);
    setStage(resumeStage);
  }

  function startOver() {
    reset();
    setStage('survey');
  }

  function onChange(id: string, value: AnswerValue | undefined) {
    setAnswers((prev) => setAnswer(prev, id, value));
  }

  function onContinue() {
    if (missingRequired(screen, answers).length > 0) {
      setShowErrors(true);
      return;
    }
    setShowErrors(false);
    if (fromReview) {
      setFromReview(false);
      setStage('review');
    } else if (transitionAfter(screen.id)) {
      setStage('transition');
    } else if (index === lastIndex) {
      setStage('review');
    } else {
      setIndex(index + 1);
    }
  }

  // From a transition screen: go on to the next section (or the review).
  function onTransitionContinue() {
    if (index === lastIndex) {
      setStage('review');
    } else {
      setIndex(index + 1);
      setStage('survey');
    }
  }

  // Transition screens are skipped when moving backwards between sections.
  function onTransitionBack() {
    setStage('survey');
  }

  function onBack() {
    setShowErrors(false);
    if (fromReview) {
      setFromReview(false);
      setStage('review');
    } else if (index === 0) {
      setResumeStage('survey');
      setStage('intro');
    } else {
      setIndex(index - 1);
    }
  }

  function onEdit(i: number) {
    setIndex(i);
    setFromReview(true);
    setShowErrors(false);
    setStage('survey');
  }

  function onEditName() {
    setResumeStage('review');
    setStage('intro');
  }

  function onSubmit() {
    if (!isValidName(respondentName)) {
      onEditName();
      return;
    }
    submission.submit(() =>
      buildPayload(answers, {
        mode: config.mode,
        responseId,
        respondentName,
        startedAt,
        submittedAt: new Date().toISOString(),
      }),
    );
  }

  // Edits are only possible while nothing is being delivered. After a rejection the old payload
  // is dropped and the edited answers get a fresh response id.
  function guardedEdit<T extends unknown[]>(fn: (...a: T) => void) {
    return (...a: T) => {
      if (submission.locked) return;
      if (submission.state.status === 'rejected') {
        submission.reset();
        setResponseId(newResponseId());
      }
      fn(...a);
    };
  }

  function newResponse() {
    reset();
    setStage('intro');
  }

  const continueLabel = fromReview
    ? 'Back to review'
    : index === lastIndex
      ? 'Review answers'
      : 'Continue';

  return (
    <div className="app">
      {config.isTest && (
        <div className="test-banner" role="note">
          {config.transport === 'sheets'
            ? 'Test mode: answers are sent to the TEST tabs only.'
            : 'Test mode: answers are saved only in this browser.'}
        </div>
      )}
      <div className="container">
        {stage === 'intro' && (
          <Intro
            hasProgress={hasProgress}
            name={respondentName}
            onNameChange={setRespondentName}
            onStart={() => {
              if (!hasProgress) setResumeStage('survey');
              goToSurvey();
            }}
            onStartOver={() => {
              // From the resume gate "start a new survey" lands on a blank welcome screen.
              if (liveGate) {
                setLiveGate(false);
                newResponse();
              } else {
                startOver();
              }
            }}
            resumeGate={liveGate}
            onResume={() => setLiveGate(false)}
          />
        )}
        {stage === 'survey' && (
          <QuestionScreen
            screen={screen}
            position={index}
            total={SCREENS.length}
            answers={answers}
            missingIds={missing}
            onChange={onChange}
            onBack={onBack}
            onContinue={onContinue}
            continueLabel={continueLabel}
          />
        )}
        {stage === 'transition' && transitionAfter(screen.id) && (
          <TransitionScreen
            transition={transitionAfter(screen.id)!}
            onBack={onTransitionBack}
            onContinue={onTransitionContinue}
          />
        )}
        {stage === 'review' && (
          <Review
            answers={answers}
            preview={preview}
            onEdit={guardedEdit(onEdit)}
            respondentName={respondentName}
            onEditName={guardedEdit(onEditName)}
            onBack={guardedEdit(() => {
              setIndex(lastIndex);
              setStage('survey');
            })}
            onSubmit={onSubmit}
            status={submission.state}
            locked={submission.locked}
            onRetry={submission.retryNow}
          />
        )}
        {stage === 'thanks' && <Thanks submitted={submitted} onNewResponse={newResponse} />}
      </div>
    </div>
  );
}
