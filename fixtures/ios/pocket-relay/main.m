#import <UIKit/UIKit.h>

@interface RelayController : UIViewController
@property(nonatomic) UILabel *status;
@property(nonatomic) NSUInteger pulses;
@end

@implementation RelayController
- (void)viewDidLoad {
    [super viewDidLoad];
    self.view.backgroundColor = UIColor.systemBackgroundColor;
    UILabel *title = [UILabel new];
    title.text = @"Pocket Relay";
    title.font = [UIFont preferredFontForTextStyle:UIFontTextStyleLargeTitle];
    self.status = [UILabel new];
    self.status.text = @"Relay offline. Send three pulses.";
    UIButton *pulse = [UIButton buttonWithType:UIButtonTypeSystem];
    pulse.configuration = [UIButtonConfiguration filledButtonConfiguration];
    [pulse setTitle:@"Send pulse" forState:UIControlStateNormal];
    [pulse addTarget:self action:@selector(sendPulse:) forControlEvents:UIControlEventTouchUpInside];
    UIStackView *layout = [[UIStackView alloc] initWithArrangedSubviews:@[title, self.status, pulse]];
    layout.axis = UILayoutConstraintAxisVertical;
    layout.spacing = 18;
    layout.translatesAutoresizingMaskIntoConstraints = NO;
    [self.view addSubview:layout];
    UILayoutGuide *safe = self.view.safeAreaLayoutGuide;
    [NSLayoutConstraint activateConstraints:@[
        [layout.leadingAnchor constraintEqualToAnchor:safe.leadingAnchor constant:24],
        [layout.trailingAnchor constraintEqualToAnchor:safe.trailingAnchor constant:-24],
        [layout.centerYAnchor constraintEqualToAnchor:safe.centerYAnchor]
    ]];
}

- (void)sendPulse:(UIButton *)sender {
    self.pulses++;
    if (self.pulses == 3) {
        self.status.text = @"Signal restored";
        sender.enabled = NO;
        return;
    }
    self.status.text = [NSString stringWithFormat:@"Pulse %lu of 3 received", (unsigned long)self.pulses];
}
@end

@interface RelayScene : UIResponder <UIWindowSceneDelegate>
@property(nonatomic) UIWindow *window;
@end

@implementation RelayScene
- (void)scene:(UIScene *)scene willConnectToSession:(UISceneSession *)session options:(UISceneConnectionOptions *)options {
    self.window = [[UIWindow alloc] initWithWindowScene:(UIWindowScene *)scene];
    self.window.rootViewController = [RelayController new];
    [self.window makeKeyAndVisible];
}
@end

@interface RelayApp : UIResponder <UIApplicationDelegate>
@end

@implementation RelayApp
- (UISceneConfiguration *)application:(UIApplication *)application configurationForConnectingSceneSession:(UISceneSession *)session
                              options:(UISceneConnectionOptions *)options {
    UISceneConfiguration *config = [[UISceneConfiguration alloc] initWithName:@"Relay" sessionRole:session.role];
    config.delegateClass = RelayScene.class;
    return config;
}
@end

int main(int argc, char *argv[]) {
    @autoreleasepool {
        return UIApplicationMain(argc, argv, nil, NSStringFromClass(RelayApp.class));
    }
}
