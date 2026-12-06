#import <XCTest/XCTest.h>

@interface RelayPlaytest : XCTestCase
@end

@implementation RelayPlaytest
- (void)testRestoresSignalAfterThreePulses {
    XCUIApplication *app = [[XCUIApplication alloc] init];
    [app launch];
    XCUIElement *pulse = app.buttons[@"Send pulse"];
    XCTAssertTrue([pulse waitForExistenceWithTimeout:10]);
    XCTAssertTrue(app.staticTexts[@"Relay offline. Send three pulses."].exists);
    [pulse tap];
    XCTAssertTrue(app.staticTexts[@"Pulse 1 of 3 received"].exists);
    [pulse tap];
    XCTAssertTrue(app.staticTexts[@"Pulse 2 of 3 received"].exists);
    [pulse tap];
    XCTAssertTrue(app.staticTexts[@"Signal restored"].exists);
    XCTAssertFalse(pulse.enabled);
}
@end
