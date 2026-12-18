# Reconcile an offline achievement

A player earns a badge offline. The first reconnect sends it to a platform service, but the reply is interrupted. A second reconnect repeats the attempt.

1. Store the earned fact locally against the correct test profile and achievement identity. Track delivery separately. Reconcile an uncertain result before retrying through the target’s supported mechanism.
2. Test offline restart, lost acknowledgment, repeated reconnect and a switch to another profile. Require one entitlement for the original profile, one visible reward and preserved local progress even when the service is unavailable.
