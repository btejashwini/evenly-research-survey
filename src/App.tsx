import { useEffect, useMemo, useState } from 'react';
import { SCREENS, transitionAfter, type Answers, type AnswerValue } from './survey/spec';
import { missingRequired, setAnswer } from './survey/logic';
import { isValidName } from './survey/respondent';
import { buildPayload, newResponseId, type ResponsePayload } from './survey/payload';
import { clearDraft, loadDraft, saveDraft, saveResponse } from './survey/storage';
import Intro from './components/Intro';
import QuestionScreen from './components/QuestionScreen';
import Review from './components/Review';
import TransitionScreen from './components/TransitionScreen';
import Thanks from './components/Thanks';

type Stage = 'intro' | 'survey' | 'transition' | 'review' | 'thanks';

export default function App() {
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
  const [saveFailed, setSaveFailed] = useState(false);
  const [submitted, setSubmitted] = useState<ResponsePayload | null>(null);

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

  const hasProgress = Object.keys(answers).length > 0 || index > 0 || resumeStage === 'review';

  // Autosave an in-progress draft so an accidental refresh doesn't lose answers.
  useEffect(() => {
    if (stage === 'survey' || stage === 'transition' || stage === 'review') {
      saveDraft({
        answers,
        index,
        stage: stage === 'review' ? 'review' : 'survey',
        responseId,
        startedAt,
        respondentName,
      });
    }
  }, [stage, answers, index, responseId, startedAt, respondentName]);

  const preview = useMemo(
    () => buildPayload(answers, { responseId, respondentName, startedAt, submittedAt: null }),
    [answers, responseId, respondentName, startedAt],
  );

  const screen = SCREENS[index];
  const missing = stage === 'survey' && showErrors ? missingRequired(screen, answers).map((f) => f.id) : [];

  function reset() {
    clearDraft();
    setAnswers({});
    setRespondentName('');
    setIndex(0);
    setResumeStage('survey');
    setFromReview(false);
    setShowErrors(false);
    setSaveFailed(false);
    setSubmitted(null);
    setResponseId(newResponseId());
    setStartedAt(new Date().toISOString());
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
    const payload = buildPayload(answers, {
      responseId,
      respondentName,
      startedAt,
      submittedAt: new Date().toISOString(),
    });
    if (!saveResponse(payload)) {
      setSaveFailed(true);
      return;
    }
    setSaveFailed(false);
    clearDraft();
    setSubmitted(payload);
    setStage('thanks');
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
      <div className="test-banner" role="note">
        Test mode: answers are saved only in this browser.
      </div>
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
            onStartOver={startOver}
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
            onEdit={onEdit}
            respondentName={respondentName}
            onEditName={onEditName}
            onBack={() => {
              setIndex(lastIndex);
              setStage('survey');
            }}
            onSubmit={onSubmit}
            saveFailed={saveFailed}
          />
        )}
        {stage === 'thanks' && submitted && <Thanks submitted={submitted} onNewResponse={newResponse} />}
      </div>
    </div>
  );
}
