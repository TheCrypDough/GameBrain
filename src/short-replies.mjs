// Only the creator's last standalone instruction can set a limit. A line of
// dialogue, a guide, an example or a constraint on each item is not a budget
// for the whole answer. Store the interpreted limit with the original question.
export function requestedWords(message) {
  const final = /(?:^|[.!?]\s+|\n)\s*(?:(?:reply|answer|respond)\s+(?:in|with)\s+)?(?:(under|fewer than|at most|no more than)\s+([1-9]\d{0,2})\s+words?|([1-9]\d{0,2})\s+words?\s+(?:max(?:imum)?|or fewer))[.!]?\s*$/iu.exec(message);
  if (!final) return;
  const max = Number(final[2] ?? final[3]) - (/^(?:under|fewer than)$/iu.test(final[1]) ? 1 : 0);
  if (max >= 1 && max <= 150) return max;
}

const words = new Intl.Segmenter('en',{ granularity:'word' });

export function replyWords(text) {
  let count = 0;
  for (const part of words.segment(text)) if (part.isWordLike) count++;
  return count;
}

export function shortReplyPrompt(max) {
  if (!Number.isInteger(max) || max < 1 || max > 150) throw new Error('Check the reply length on the question.');
  return 'Answer in at most '+max+' words total, including any labels. Aim for '+Math.max(1,Math.floor(max * .67))+
    '. Give the requested words directly. Skip introductions, extra tips, word counts, formatting and sign-offs. Keep the creator’s approved constraints.';
}

// The first attempt can be incomplete or too long. Try once more against
// identical context. An unapproved reply must never become an instruction.
export async function shortReply({limit, request, complete, completeAnswer, installedDigest, board, review}) {
  const [system, context] = request.messages;
  let correction = '';
  const budget = limit ? shortReplyPrompt(limit) : 'Give a shorter complete answer.';
  const alternative = reason => {
    // Only fixed Studio text can replace a twice-rejected answer.
    const fallback=review.fallback;
    if (fallback && (!limit || replyWords(fallback)<=limit)) return {status:'completed',answer:fallback};
    throw new Error(reason);
  };
  for (let attempt=0;attempt<2;attempt++) {
    const result = await complete({ ...request, messages:[{...system,content:system.content+correction},context] });
    if (request.digest !== await installedDigest()) throw new Error('The approved model changed during the specialist reply.');
    if (result?.message?.role !== 'assistant' || result.message.function_call || result.message.tool_calls?.length) {
      throw new Error('This specialist question accepts only a text reply.');
    }
    if (result.truncated) {
      correction = ' The last response stopped early.';
    } else {
      const raw = completeAnswer(result);
      let reply;
      if (board) {
        try { reply = board.read(raw); }
        catch {
          correction = ' The last camera plan did not match the requested format. Pick only the listed values.';
          continue;
        }
      } else if (review?.read) {
        const answer=review.read(raw);
        if (!answer) {
          if (attempt) return alternative(review.failure ?? 'The specialist couldn’t keep the same speaker through all three lines.');
          correction=' The last draft did not match the requested form. '+review.guidance;
          continue;
        }
        reply={status:'completed',answer};
      } else reply = {status:'completed',answer:raw.trim()};
      const {answer} = reply;
      const issue = review?.check(answer);
      if (issue) {
        if (attempt) return alternative('The specialist could not meet a requested condition. '+(review.failure??issue));
        correction = ' '+issue+(review.format?' Use only the requested JSON.':'');
      } else if (answer.length > 3600) correction = ' The last response was too long.';
      else {
        const count = replyWords(answer);
        if (count && (!limit || count <= limit)) return reply;
        correction = ' The last response had '+count+' words.';
      }
    }
    correction += board ? ' Keep both cameras still. Use only the required JSON.' :
      ' Start over with just the essentials. '+budget;
  }
  if (board) throw new Error('No complete pair of camera plans fit the brief. Check the reply length and try the artist again.');
  if (!limit) throw new Error('No complete reply arrived after two attempts. Try a smaller question.');
  throw new Error('No complete reply fit the '+limit+'-word limit after two attempts. Try a smaller question or a higher limit.');
}
