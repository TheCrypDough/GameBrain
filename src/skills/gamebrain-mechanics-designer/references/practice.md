# Give a tied request a fair second chance

A lift has one seat. Two riders request it on the same simulation tick. Requests can arrive in either order. Show how each rider can predict the outcome.

1. Use the shared tick first and a stable tie rule second. Store the other request at the head of the next queue. Tell the waiting rider that the next slot is reserved.
2. Replay with deliveries reversed, then tie the same riders again. The first result should match across runs. The waiting rider gets the second trip unless they withdraw.
