import { InvalidStateTransitionError } from './invalid-state-transition.error';
import { PaymentStateMachine } from './payment-state-machine';
import { PaymentStatus } from './payment-status.enum';

describe('PaymentStateMachine', () => {
  let stateMachine: PaymentStateMachine;

  beforeEach(() => {
    stateMachine = new PaymentStateMachine();
  });

  describe('valid transitions (Section 2.5 / FR-11)', () => {
    const validTransitions: Array<[PaymentStatus, PaymentStatus]> = [
      [PaymentStatus.INITIATED, PaymentStatus.FUNDS_HELD],
      [PaymentStatus.INITIATED, PaymentStatus.REJECTED],
      [PaymentStatus.FUNDS_HELD, PaymentStatus.SENT_TO_BILLER],
      [PaymentStatus.SENT_TO_BILLER, PaymentStatus.COMPLETED],
      [PaymentStatus.SENT_TO_BILLER, PaymentStatus.FAILED],
      [PaymentStatus.SENT_TO_BILLER, PaymentStatus.UNKNOWN],
      [PaymentStatus.UNKNOWN, PaymentStatus.COMPLETED],
      [PaymentStatus.UNKNOWN, PaymentStatus.FAILED],
      [PaymentStatus.FAILED, PaymentStatus.REFUNDED],
    ];

    it.each(validTransitions)(
      'allows valid transition %s -> %s',
      (from, to) => {
        expect(stateMachine.canTransition(from, to)).toBe(true);
        expect(stateMachine.transition(from, to)).toBe(to);
      },
    );
  });

  describe('forbidden Unknown -> Refunded direct jump', () => {
    it('rejects direct transition from UNKNOWN to REFUNDED', () => {
      expect(
        stateMachine.canTransition(
          PaymentStatus.UNKNOWN,
          PaymentStatus.REFUNDED,
        ),
      ).toBe(false);

      expect(() =>
        stateMachine.transition(PaymentStatus.UNKNOWN, PaymentStatus.REFUNDED),
      ).toThrow(InvalidStateTransitionError);
    });
  });

  describe('final states are immutable (Completed, Rejected, Refunded)', () => {
    const finalStates: PaymentStatus[] = [
      PaymentStatus.COMPLETED,
      PaymentStatus.REJECTED,
      PaymentStatus.REFUNDED,
    ];
    const allStates: PaymentStatus[] = Object.values(PaymentStatus);

    it.each(finalStates)('identifies %s as a final state', (status) => {
      expect(stateMachine.isFinalState(status)).toBe(true);
    });

    const nonFinalStates: PaymentStatus[] = [
      PaymentStatus.INITIATED,
      PaymentStatus.FUNDS_HELD,
      PaymentStatus.SENT_TO_BILLER,
      PaymentStatus.FAILED,
      PaymentStatus.UNKNOWN,
    ];

    it.each(nonFinalStates)(
      'identifies %s as a non-final state',
      (status) => {
        expect(stateMachine.isFinalState(status)).toBe(false);
      },
    );

    const transitionsOutOfFinalStates: Array<[PaymentStatus, PaymentStatus]> =
      finalStates.flatMap((from) =>
        allStates.map((to): [PaymentStatus, PaymentStatus] => [from, to]),
      );

    it.each(transitionsOutOfFinalStates)(
      'blocks transition out of final state: %s -> %s',
      (from, to) => {
        expect(stateMachine.canTransition(from, to)).toBe(false);
        expect(() => stateMachine.transition(from, to)).toThrow(
          InvalidStateTransitionError,
        );
      },
    );

    it('blocks COMPLETED -> REFUNDED and COMPLETED -> FAILED (FR-27 uses RefundRequest, not a state transition)', () => {
      expect(() =>
        stateMachine.transition(
          PaymentStatus.COMPLETED,
          PaymentStatus.REFUNDED,
        ),
      ).toThrow(InvalidStateTransitionError);

      expect(() =>
        stateMachine.transition(PaymentStatus.COMPLETED, PaymentStatus.FAILED),
      ).toThrow(InvalidStateTransitionError);
    });
  });

  describe('step-skipping and backward transitions', () => {
    const illegalTransitions: Array<[PaymentStatus, PaymentStatus]> = [
      // Skipping steps from INITIATED
      [PaymentStatus.INITIATED, PaymentStatus.SENT_TO_BILLER],
      [PaymentStatus.INITIATED, PaymentStatus.COMPLETED],
      [PaymentStatus.INITIATED, PaymentStatus.FAILED],
      [PaymentStatus.INITIATED, PaymentStatus.UNKNOWN],
      [PaymentStatus.INITIATED, PaymentStatus.REFUNDED],
      // Skipping steps or reversing from FUNDS_HELD
      [PaymentStatus.FUNDS_HELD, PaymentStatus.COMPLETED],
      [PaymentStatus.FUNDS_HELD, PaymentStatus.FAILED],
      [PaymentStatus.FUNDS_HELD, PaymentStatus.UNKNOWN],
      [PaymentStatus.FUNDS_HELD, PaymentStatus.REFUNDED],
      [PaymentStatus.FUNDS_HELD, PaymentStatus.REJECTED],
      [PaymentStatus.FUNDS_HELD, PaymentStatus.INITIATED],
      // Illegal transitions from SENT_TO_BILLER
      [PaymentStatus.SENT_TO_BILLER, PaymentStatus.REFUNDED],
      [PaymentStatus.SENT_TO_BILLER, PaymentStatus.REJECTED],
      [PaymentStatus.SENT_TO_BILLER, PaymentStatus.FUNDS_HELD],
      [PaymentStatus.SENT_TO_BILLER, PaymentStatus.INITIATED],
      // Illegal transitions from UNKNOWN
      [PaymentStatus.UNKNOWN, PaymentStatus.SENT_TO_BILLER],
      [PaymentStatus.UNKNOWN, PaymentStatus.FUNDS_HELD],
      [PaymentStatus.UNKNOWN, PaymentStatus.REJECTED],
      [PaymentStatus.UNKNOWN, PaymentStatus.INITIATED],
      // Illegal transitions from FAILED
      [PaymentStatus.FAILED, PaymentStatus.COMPLETED],
      [PaymentStatus.FAILED, PaymentStatus.UNKNOWN],
      [PaymentStatus.FAILED, PaymentStatus.SENT_TO_BILLER],
      [PaymentStatus.FAILED, PaymentStatus.REJECTED],
    ];

    it.each(illegalTransitions)(
      'rejects illegal transition %s -> %s',
      (from, to) => {
        expect(stateMachine.canTransition(from, to)).toBe(false);
        expect(() => stateMachine.transition(from, to)).toThrow(
          InvalidStateTransitionError,
        );
      },
    );
  });

  describe('self-transitions', () => {
    const allStates: PaymentStatus[] = Object.values(PaymentStatus);

    it.each(allStates)('rejects self-transition %s -> %s', (status) => {
      expect(stateMachine.canTransition(status, status)).toBe(false);
      expect(() => stateMachine.transition(status, status)).toThrow(
        InvalidStateTransitionError,
      );
    });
  });

  describe('error details', () => {
    it('attaches source and target statuses to InvalidStateTransitionError', () => {
      let caughtError: unknown;
      try {
        stateMachine.transition(PaymentStatus.UNKNOWN, PaymentStatus.REFUNDED);
      } catch (error) {
        caughtError = error;
      }
      expect(caughtError).toBeInstanceOf(InvalidStateTransitionError);
      const transitionError = caughtError as InvalidStateTransitionError;
      expect(transitionError.from).toBe(PaymentStatus.UNKNOWN);
      expect(transitionError.to).toBe(PaymentStatus.REFUNDED);
    });
  });
});