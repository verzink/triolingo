import { type CallbackActorLogic, createActor, createMachine, type EventObject } from "xstate";

export function startActor<TCommand extends EventObject, TInput>(
  logic: CallbackActorLogic<TCommand, TInput>,
  input: TInput,
) {
  const sentBack: EventObject[] = [];
  const parent = createActor(
    createMachine({
      initial: "running",
      states: {
        running: { invoke: { src: logic, input }, on: { STOP: "stopped" } },
        stopped: {},
      },
      on: {
        "*": {
          actions: ({ event }) => {
            sentBack.push(event);
          },
        },
      },
    }),
  ).start();
  return { sentBack, stop: () => parent.send({ type: "STOP" }) };
}
