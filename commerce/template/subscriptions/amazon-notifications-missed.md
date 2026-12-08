The hourly pull brought in **{{ event.count }}** order(s) on **{{ event.channel }}** that Amazon's push should have delivered. They are imported; only the push is late or broken.

Check, in this order: the queue's dead-letter queue and the EventBridge Pipe's failures in your AWS account (a 401 there means the API destination's header doesn't match the Amazon connection's **pushHeader** / **pushSecret**), then that the ORDER_CHANGE subscription still exists on Amazon (getSubscription). The commerce skill's Amazon push setup walks through each part.
