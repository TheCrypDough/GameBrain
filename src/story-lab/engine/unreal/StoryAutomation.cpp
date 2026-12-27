#include "StoryTake.h"
#include "Misc/AutomationTest.h"

#if WITH_DEV_AUTOMATION_TESTS
IMPLEMENT_SIMPLE_AUTOMATION_TEST(FGameBrainStoryRehearsal, "GameBrain.Story.ApprovedTake",
    EAutomationTestFlags::EditorContext | EAutomationTestFlags::ProductFilter)

bool FGameBrainStoryRehearsal::RunTest(const FString& Parameters)
{
    using namespace GameBrainStory;
    Take Script;
    if (!TestTrue(TEXT("Load this project's words, camera paths and marks"), Script.Load())) return false;
    Clock Player;
    Player.Cut = Script.Cut;
    Player.Begin(false);
    Player.Advance(Script.Cut.Handoff);
    TestTrue(TEXT("The film makes the saved choice"), Player.Result() == Script.Cut.Film && !Player.Waiting());
    for (Route Side : {Route::Left, Route::Right})
    {
        for (bool Skip : {false, true})
        {
            Player.Begin(true);
            if (Skip) Player.Skip();
            else Player.Advance(4000);
            TestTrue(TEXT("Wait for a decision"), Player.Waiting() && !Player.IsRunning());
            TestTrue(TEXT("Use the control mark"), &Script.Sample(Player.View()) == &Script.Control);
            TestEqual(TEXT("Show the right cue"), Script.Caption(Player), Skip ? Script.Reminder : Script.Line);
            TestTrue(TEXT("Only one decision"), Player.Choose(Side) && !Player.Choose(Side));
            TestEqual(TEXT("Immediate reply"), Script.Caption(Player), Script.Outcome(Side).Reply);
            Player.Next();
            TestEqual(TEXT("Later consequence"), Script.Caption(Player), Script.Outcome(Side).Later);
            Player.Next();
            TestTrue(TEXT("Hold the last image"), Player.Ended() && Player.View().Index == Script.LeftTrack.Num() - 1);
        }
    }
    return true;
}

IMPLEMENT_SIMPLE_AUTOMATION_TEST(FGameBrainStoryPaths, "GameBrain.Story.RoomsAndReplay",
    EAutomationTestFlags::EditorContext | EAutomationTestFlags::ProductFilter)

bool FGameBrainStoryPaths::RunTest(const FString& Parameters)
{
    using namespace GameBrainStory;
    TArray<Take> Scripts;
    Session Story;
    if (!TestTrue(TEXT("Load all rooms and routes"), LoadStory(Scripts, Story))) return false;
    Story.Begin(false);
    Story.Advance(5000);
    TestTrue(TEXT("A complete authored film without a save"), Story.Complete && !Story.CanWatch());
    for (Route First : {Route::Left, Route::Right})
    {
        const int Target = First == Route::Left ? Story.Links.Left : Story.Links.Right;
        for (Route Last : {Route::Left, Route::Right})
        {
            Story.Begin(true);
            Story.Player.Skip();
            if (!TestTrue(TEXT("Decision at the first mark"), Story.Choose(First))) return false;
            Story.Advance(5000);
            if (Target >= 0)
            {
                if (!TestTrue(TEXT("Stopped at the right mark"), Story.Player.Waiting() && Story.Slot == Target)) return false;
                TestEqual(TEXT("The new clue"), Scripts[Target].Caption(Story.Player), Scripts[Target].Line);
                Story.Change();
                if (!TestTrue(TEXT("Change an unfinished play"), Story.Player.Waiting() && Story.Choose(First))) return false;
                Story.Next();
                Story.Next();
                Story.Player.Skip();
                TestEqual(TEXT("Recover after Skip"), Scripts[Target].Caption(Story.Player), Scripts[Target].Reminder);
                if (!TestTrue(TEXT("Take the second action"), Story.Choose(Last))) return false;
                Story.Advance(5000);
            }
            TestTrue(TEXT("Allow completed play replay"), Story.CanWatch());
            Story.Watch();
            Story.Advance(5000);
            TestTrue(TEXT("Watch the same choices"), !Story.Player.IsPlay() && Story.Current.Steps[0].Branch == First
                && Story.Player.Result() == (Target >= 0 ? Last : First));
        }
    }
    return true;
}
#endif
